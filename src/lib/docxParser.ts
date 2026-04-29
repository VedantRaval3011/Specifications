import * as mammoth from 'mammoth';
import * as fs from 'fs';
import * as path from 'path';
import WordExtractor from 'word-extractor';
import * as cheerio from 'cheerio';
import JSZip from 'jszip';

export interface ExtractedDocxData {
  productCode?: string;
  productName?: string;
  mfcNo?: string;
  specificationNo?: string;
  supersedesNo?: string;
  versionNo?: string;
  effectiveDate?: string;
  reviewDate?: string;
  pageNumber?: string;
  genericName?: string;
  rawText?: string;
  extractionDebug?: ExtractionDebugInfo;
  mfcName?: string; // Add mfcName as it was used in fallback merging
  reference?: string;
  department?: string;
  pageNo?: string; // pageNumber vs pageNo consistency? User uses pageNo in model.
  revisionHistory?: RevisionHistoryEntry[];
}

export interface RevisionHistoryEntry {
  revisionNo: string;
  date: string;
  reason: string;
  mfcNo?: string; // Sometimes headers include MFC No
}

export interface ExtractionDebugInfo {
  headerTableFound: boolean;
  extractedFrom: string;
  missingFields: string[];
  rawHeaderSnapshot: boolean;
}

/**
 * LABEL_MAP for strict exact matching
 * keys are normalized (uppercase, only letters A-Z)
 */
const LABEL_MAP: Record<string, keyof Omit<ExtractedDocxData, 'extractionDebug' | 'rawText' | 'revisionHistory'>> = {
  'MFCNO': 'mfcNo',
  'MFRNO': 'mfcNo',
  'MFCNAME': 'mfcName',
  'MFRNAME': 'mfcName',
  'PRODUCTCODE': 'productCode',
  'PRODUCTNAME': 'productName',
  'REFERENCE': 'reference', // Corrected from productCode
  'SPECIFICATIONNO': 'specificationNo',
  'VERSIONNO': 'versionNo',
  'SUPERSEDESNO': 'supersedesNo',
  'EFFECTIVEDATE': 'effectiveDate',
  'REVIEWDATE': 'reviewDate',
  'DEPARTMENT': 'department', 
  'PAGENO': 'pageNo', 
};

/**
 * Parse a DOCX or DOC file and extract structured data
 * STRICT MODE: Only reads from the FIRST TABLE in the document body.
 * FALLBACK: If body extraction fails, reads from word/header1.xml.
 */
export async function parseDocxFile(filePath: string): Promise<ExtractedDocxData> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  const ext = path.extname(filePath).toLowerCase();
  
  if (ext === '.doc') {
    // Legacy .doc support
    const extractor = new WordExtractor();
    const doc = await extractor.extract(filePath);
    return {
      rawText: doc.getBody(),
      extractionDebug: {
        headerTableFound: false,
        extractedFrom: 'legacy_doc_fallback',
        missingFields: ['all'],
        rawHeaderSnapshot: false
      }
    };
  }

  // DOCX Handling
  const buffer = fs.readFileSync(filePath);
  
  // Convert to HTML to preserve table structure
  const result = await mammoth.convertToHtml({ buffer });
  const html = result.value;
  
  // Strict Parsing Logic (Body First)
  const data = extractFromFirstTable(html);
  
  // Extract Revision History
  data.revisionHistory = extractRevisionHistory(html);
  
  // Extract raw text for debug/context
  const rawTextResult = await mammoth.extractRawText({ buffer });
  data.rawText = rawTextResult.value;

  // --- FALLBACK: HEADER XML ---
  // If we missed critical fields (e.g. Product Code), check the Header XML directly.
  const missingEssential = !data.productCode && !data.mfcNo;
  
  if (missingEssential) {
    try {
      const headerData = await extractFromHeaderXml(buffer);
      
      if (headerData.productCode || headerData.mfcNo) {
        // Merge header data
        Object.assign(data, headerData);
        
        // Update debug info
        if (!data.extractionDebug) {
            data.extractionDebug = {
                headerTableFound: true,
                extractedFrom: 'header_xml',
                missingFields: [],
                rawHeaderSnapshot: false
            };
        } else {
           data.extractionDebug.extractedFrom = 'header_xml';
           data.extractionDebug.headerTableFound = true;
        }
        
        // Recalculate missing fields
        const requiredFields = ['productCode', 'mfcNo', 'specificationNo', 'versionNo'];
        if (data.extractionDebug) {
            data.extractionDebug.missingFields = requiredFields.filter(f => !data[f as keyof ExtractedDocxData]);
        }
      }
    } catch (headerErr) {
      // console.warn('Header XML parsing failed:', headerErr);
    }
  }

  return data;
}

/**
 * Fallback: Extract data from word/header1.xml
 */
async function extractFromHeaderXml(buffer: Buffer): Promise<Partial<ExtractedDocxData>> {
  const result: Partial<ExtractedDocxData> = {};
  
  try {
    const zip = await JSZip.loadAsync(buffer);
    
    // Find header files (header1.xml, header2.xml)
    // Sometimes header is simply header1.xml
    const headerFiles = Object.keys(zip.files).filter(f => f.match(/^word\/header\d+\.xml$/));
    
    // Priorities: header1 (usually first page/main header)
    headerFiles.sort(); 

    for (const fileName of headerFiles) {
        const content = await zip.file(fileName)?.async('string');
        if (!content) continue;
        
        // Parse XML with cheerio
        const $ = cheerio.load(content, { xmlMode: true });
        
        // Find all tables
        const tables = $('w\\:tbl');
        
        if (tables.length > 0) {
           // Iterate all tables in header
           tables.each((_, tbl) => {
               $(tbl).find('w\\:tr').each((_, rowElem) => {
                   const row = $(rowElem);
                   const cells = row.find('w\\:tc');
                   if (cells.length < 2) return;
                   
                   // Helper to extract text from a cell (merging runs)
                   const extractText = (cell: any) => {
                       return $(cell).find('w\\:t').map((_, t) => $(t).text()).get().join('').trim();
                   };
                   
                   for (let i = 0; i < cells.length; i++) {
                       const cellText = extractText(cells[i]);
                       const cleanLabel = cellText.toUpperCase().replace(/[^A-Z0-9]/g, '');
                       const fieldName = LABEL_MAP[cleanLabel];
                       
                       if (fieldName) {
                           // Try next cell
                           if (i + 1 < cells.length) {
                               const valText = extractText(cells[i+1]);
                               if (valText && !isPlaceholder(valText)) {
                                   result[fieldName] = cleanValue(valText);
                               }
                           }
                           // Sometimes the value is in the SAME cell (e.g. "MFC No: 123")
                           // But usually in table it's separate.
                           // If separate cell is empty, check if label cell has value?
                           // "MFC NO: 123" -> Split?
                           if (!result[fieldName] && cellText.includes(':')) {
                               const parts = cellText.split(':');
                               if (parts.length > 1) {
                                   const val = parts.slice(1).join(':');
                                   if (val && !isPlaceholder(val)) {
                                       result[fieldName] = cleanValue(val);
                                   }
                               }
                           }
                       }
                   }
               });
           });
           
           if (result.productCode || result.mfcNo) break; 
        }
    }
  } catch (err) {
      // ignore
  }
  return result;
}

/**
 * Core Logic: Find First Table -> Parse Rows -> Map Labels -> Values
 */
function extractFromFirstTable(html: string): ExtractedDocxData {
  const $ = cheerio.load(html);
  const data: ExtractedDocxData = {};
  const debug: ExtractionDebugInfo = {
    headerTableFound: false,
    extractedFrom: 'none',
    missingFields: [],
    rawHeaderSnapshot: false
  };

  // Find the FIRST table in the body
  const firstTable = $('table').first();
  
  if (firstTable.length > 0) {
    debug.headerTableFound = true;
    debug.extractedFrom = 'document_first_table';
    
    // Iterate over rows
    firstTable.find('tr').each((_, row) => {
      const cells = $(row).find('td');
      if (cells.length >= 2) {
        // Strict Assumption: Column 1 = Label, Column 2 = Value
        const labelRaw = $(cells[0]).text().trim();
        const valueRaw = $(cells[1]).text().trim();

        if (labelRaw && valueRaw) {
          const normalizedLabel = labelRaw.toUpperCase().replace(/[^A-Z]/g, ''); // Remove all non-letters
          const mappedField = LABEL_MAP[normalizedLabel];

          if (mappedField) {
             // Special handling for values
             const value = cleanValue(valueRaw);
             if (value && !isPlaceholder(value)) {
                 data[mappedField] = value;
             }
          }
           // Special case: Page Number might be in different format or label
           if (normalizedLabel.includes('PAGE')) {
               data.pageNo = cleanValue(valueRaw);
           }
        }
      }
    });
  }

  // Validate Missing Fields
  const requiredFields = ['productCode', 'mfcNo', 'specificationNo', 'versionNo'];
  debug.missingFields = requiredFields.filter(f => !data[f as keyof ExtractedDocxData]);

  data.extractionDebug = debug;
  return data;
}

/**
 * Extract Revision History from tables
 * LOOK for table with headers like "Revision No", "Date", "Reason"
 */
function extractRevisionHistory(html: string): RevisionHistoryEntry[] {
  const $ = cheerio.load(html);
  const history: RevisionHistoryEntry[] = [];

  $('table').each((_, table) => {
    // Check headers
    const headers = $(table).find('tr').first().text().toLowerCase();
    if (headers.includes('revision') && headers.includes('date') && (headers.includes('reason') || headers.includes('nature of change'))) {
      // This is likely the revision history table
      $(table).find('tr').each((i, row) => {
        if (i === 0) return; // Skip header

        const cells = $(row).find('td');
        if (cells.length >= 3) { // Expecting at least Rev, Date, Reason
           // Extract text helper
           const cellText = (idx: number) => $(cells[idx]).text().trim();
           
           const revNo = cellText(0);
           const date = cellText(1);
           const reason = cellText(2);
           
           if (revNo && date) {
               history.push({
                   revisionNo: revNo,
                   date: date,
                   reason: reason,
                   // Optional: try to find MFC if it's there (sometimes 4th col)
                   mfcNo: cells.length > 3 ? cellText(3) : undefined
               });
           }
        }
      });
    }
  });

  return history;
}

function cleanValue(val: string): string {
  // Remove zero-width spaces, excessive whitespace
  return val.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
}

function isPlaceholder(val: string): boolean {
  const v = val.toUpperCase();
  return v === 'REMAIN' || v === 'REVISED' || v === 'HAVE' || v === '-' || v === 'N/A';
}

/**
 * List all DOCX files in a directory
 */
export function listDocxFiles(directoryPath: string): string[] {
  if (!fs.existsSync(directoryPath)) {
    return [];
  }

  const files = fs.readdirSync(directoryPath);
  return files.filter(file => 
    file.toLowerCase().endsWith('.docx') || file.toLowerCase().endsWith('.doc')
  );
}

/**
 * Get full file path
 */
export function getFilePath(directoryPath: string, fileName: string): string {
  return path.join(directoryPath, fileName);
}

export default {
  parseDocxFile,
  listDocxFiles,
  getFilePath,
};
