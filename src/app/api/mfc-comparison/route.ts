import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { Formula } from '@/models/Formula';
import { parseDocxFile, listDocxFiles, getFilePath } from '@/lib/docxParser';
import path from 'path';
import * as fs from 'fs';

interface MfcEntry {
  masterCardNo: string;
  productCode: string;
  productName: string;
  specification: string;
  foundInDocx: boolean;
  docxFiles: string[];
}

interface DocxMfcData {
  fileName: string;
  mfrNo: string | null;
  productCode: string | null;
  productName: string | null;
  specificationNo: string | null;
}

// Cache for parsed DOCX data (persist across requests in dev mode)
let docxCache: Map<string, DocxMfcData> | null = null;
let cacheTimestamp: number = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

/**
 * Fast extraction from filename only - much faster than full parsing
 */
function extractFromFilename(fileName: string): DocxMfcData {
  // Extract product code pattern from filename: VP049B6H, IP027B21D, CS040G1IB etc.
  const patterns = [
    /([A-Z]{2}\d{3}B\d{1,3}[A-Z]{1,2})/i,  // VP049B6H, IP027B21D
    /([A-Z]{2}\d{3}[A-Z]\d+[A-Z]*)/i,       // CS040G1IB
    /_([A-Z]{2}\d{3}B\d+[A-Z]?)/i,          // With underscore prefix
    /(SPF[A-Z]{2}\d{3}[A-Z0-9\-]+)/i,       // SPF codes
  ];

  let productCode: string | null = null;
  let mfrNo: string | null = null;

  for (const pattern of patterns) {
    const match = fileName.match(pattern);
    if (match && match[1]) {
      if (match[1].toUpperCase().startsWith('SPF')) {
        mfrNo = match[1].toUpperCase();
      } else {
        productCode = match[1].toUpperCase();
      }
    }
  }

  // Extract product name from filename
  const baseName = fileName
    .replace(/\.(docx?|pdf)$/i, '')
    .replace(/_FP\s*SPEC.*$/i, '')
    .replace(/^\d+\.\s*/, '')
    .replace(/_[A-Z]{2}\d{3}B\d+[A-Z]?$/i, '')
    .trim();

  return {
    fileName,
    mfrNo,
    productCode,
    productName: baseName || null,
    specificationNo: null,
  };
}

/**
 * Batch parse files with concurrency limit
 */
async function parseFilesInBatches(
  filesDir: string,
  fileNames: string[],
  batchSize: number = 10
): Promise<DocxMfcData[]> {
  const results: DocxMfcData[] = [];
  
  for (let i = 0; i < fileNames.length; i += batchSize) {
    const batch = fileNames.slice(i, i + batchSize);
    const batchPromises = batch.map(async (fileName) => {
      try {
        const filePath = getFilePath(filesDir, fileName);
        const extractedData = await parseDocxFile(filePath);
        
        return {
          fileName,
          mfrNo: extractedData.mfcNo?.toUpperCase() || null,
          productCode: extractedData.productCode?.toUpperCase() || null,
          productName: extractedData.productName || null,
          specificationNo: extractedData.specificationNo || null,
        };
      } catch (error) {
        console.error(`Error parsing ${fileName}:`, error);
        // Fallback to filename extraction
        return extractFromFilename(fileName);
      }
    });
    
    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);
  }
  
  return results;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const mode = url.searchParams.get('mode') || 'fast'; // 'fast' or 'full'
    const forceRefresh = url.searchParams.get('refresh') === 'true';
    
    await connectToDatabase();

    // 1. Get all MFC/MFR codes from MongoDB Formula collection
    const formulas = await Formula.find({}).lean();
    
    // Build a map of MFC codes from the database
    const dbMfcMap = new Map<string, MfcEntry>();
    
    for (const formula of formulas) {
      const masterCardNo = formula.masterFormulaDetails?.masterCardNo;
      if (masterCardNo) {
        dbMfcMap.set(masterCardNo.toUpperCase(), {
          masterCardNo: masterCardNo,
          productCode: formula.masterFormulaDetails?.productCode || '',
          productName: formula.masterFormulaDetails?.productName || '',
          specification: formula.masterFormulaDetails?.specification || '',
          foundInDocx: false,
          docxFiles: [],
        });
      }
    }

    // 2. Get DOCX file data (from cache or parse)
    const filesDir = path.join(process.cwd(), 'files');
    const docxFileNames = listDocxFiles(filesDir);
    
    let docxMfcList: DocxMfcData[] = [];
    const now = Date.now();
    
    // Check cache
    if (!forceRefresh && docxCache && (now - cacheTimestamp) < CACHE_TTL) {
      // Use cached data
      docxMfcList = Array.from(docxCache.values());
    } else {
      // Parse files based on mode
      if (mode === 'fast') {
        // Fast mode: extract from filenames only (instant)
        docxMfcList = docxFileNames.map(fileName => extractFromFilename(fileName));
      } else {
        // Full mode: parse all files (slow but accurate)
        docxMfcList = await parseFilesInBatches(filesDir, docxFileNames, 20);
      }
      
      // Update cache
      docxCache = new Map();
      for (const data of docxMfcList) {
        docxCache.set(data.fileName, data);
      }
      cacheTimestamp = now;
    }
    
    // Build lookup maps
    const docxMfcToFiles = new Map<string, string[]>();
    
    for (const docxData of docxMfcList) {
      // Track by MFR No
      if (docxData.mfrNo) {
        if (!docxMfcToFiles.has(docxData.mfrNo)) {
          docxMfcToFiles.set(docxData.mfrNo, []);
        }
        docxMfcToFiles.get(docxData.mfrNo)!.push(docxData.fileName);
      }
      
      // Track by Product Code
      if (docxData.productCode) {
        if (!docxMfcToFiles.has(docxData.productCode)) {
          docxMfcToFiles.set(docxData.productCode, []);
        }
        docxMfcToFiles.get(docxData.productCode)!.push(docxData.fileName);
      }
    }

    // 3. Compare and update the database MFC entries with DOCX file references
    for (const [mfcKey, entry] of dbMfcMap) {
      const filesWithMfc = docxMfcToFiles.get(mfcKey);
      const filesWithProductCode = docxMfcToFiles.get(entry.productCode.toUpperCase());
      
      const allFiles = new Set<string>();
      if (filesWithMfc) filesWithMfc.forEach(f => allFiles.add(f));
      if (filesWithProductCode) filesWithProductCode.forEach(f => allFiles.add(f));
      
      if (allFiles.size > 0) {
        entry.foundInDocx = true;
        entry.docxFiles = Array.from(allFiles);
      }
    }

    // 4. Build the response
    const allMfcEntries = Array.from(dbMfcMap.values());
    const foundInDocx = allMfcEntries.filter(e => e.foundInDocx);
    const notFoundInDocx = allMfcEntries.filter(e => !e.foundInDocx);

    // Get unique MFCs from DOCX that are NOT in the database
    const dbMfcKeys = new Set(dbMfcMap.keys());
    const dbProductCodes = new Set(allMfcEntries.map(e => e.productCode.toUpperCase()));
    const docxOnlyMfcs: DocxMfcData[] = [];
    
    for (const docxData of docxMfcList) {
      const mfrInDb = docxData.mfrNo && dbMfcKeys.has(docxData.mfrNo);
      const productCodeInDb = docxData.productCode && dbProductCodes.has(docxData.productCode);
      
      if (!mfrInDb && !productCodeInDb && (docxData.mfrNo || docxData.productCode)) {
        docxOnlyMfcs.push(docxData);
      }
    }

    return NextResponse.json({
      success: true,
      mode,
      cached: !forceRefresh && docxCache !== null && (now - cacheTimestamp) < CACHE_TTL,
      summary: {
        totalMfcInDatabase: dbMfcMap.size,
        totalDocxFiles: docxFileNames.length,
        mfcFoundInDocx: foundInDocx.length,
        mfcNotFoundInDocx: notFoundInDocx.length,
        docxOnlyMfcs: docxOnlyMfcs.length,
      },
      // MFCs in database with their DOCX file associations
      databaseMfcs: allMfcEntries,
      // MFCs only found in DOCX but not in database
      docxOnlyMfcs: docxOnlyMfcs,
      // All DOCX files with extracted data
      docxFiles: docxMfcList,
    });

  } catch (error) {
    console.error('MFC Comparison Error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error occurred' 
      },
      { status: 500 }
    );
  }
}
