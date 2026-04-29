import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { XMLParser } from 'fast-xml-parser';
import connectToDatabase from '@/lib/db';
import ProductMaster from '@/models/ProductMaster';

// Define extraction targets to make the code cleaner and more maintainable
// We will search for keys that *contain* these strings (case-insensitive) if exact match fails
const FIELD_MAPPINGS = {
  productCode: ['Product Code', 'ProductCode'],
  productName: ['ITMNAME', 'Product Name', 'ProductName', 'Generic Name'], // ITMNAME is the primary tag in the XML
  masterCardNumber: ['Master Card No', 'MasterCardNo', 'Master Card Num'],
  department: ['Department'],
  effectiveBatchNo: ['PRIZEEFF', 'Effective Batch No', 'EffectiveBatchNo', 'PrizeEff'],
};

interface ScanSummary {
  filesScanned: number;
  recordsFound: number;
  inserted: number;
  duplicates: number;
  errors: number; // Added to track file errors
}

interface LogEntry {
  type: 'success' | 'duplicate' | 'error' | 'info' | 'warning';
  message: string;
  file?: string;
  details?: unknown;
}

export async function POST() {
  const summary: ScanSummary = {
    filesScanned: 0,
    recordsFound: 0,
    inserted: 0,
    duplicates: 0,
    errors: 0,
  };
  const logs: LogEntry[] = [];
  const start = Date.now();

  try {
    await connectToDatabase();
    
    const xmlDir = path.join(process.cwd(), 'xml-files');
    
    // Ensure directory exists
    if (!fs.existsSync(xmlDir)) {
      fs.mkdirSync(xmlDir, { recursive: true });
      logs.push({ type: 'info', message: 'Created /xml-files directory as it did not exist.' });
    }

    const files = fs.readdirSync(xmlDir);
    const xmlFiles = files.filter(file => file.toLowerCase().endsWith('.xml'));
    summary.filesScanned = xmlFiles.length;

    logs.push({ type: 'info', message: `Found ${xmlFiles.length} XML files in ${xmlDir}` });

    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '',
      textNodeName: 'value', // In case of <tag>value</tag>
    });

    for (const file of xmlFiles) {
      const filePath = path.join(xmlDir, file);
      
      let fileContent = '';
      try {
        fileContent = fs.readFileSync(filePath, 'utf-8');
        
        // Basic validation: Check if file is empty
        if (!fileContent.trim()) {
           logs.push({ type: 'warning', file, message: 'File is empty, skipping.' });
           summary.errors++;
           continue;
        }

        const data = parser.parse(fileContent);
        
        // Use helper function - FIRST ATTEMPT
        const success = await processParsedData(data, file, logs, summary, false);

        // If extraction failed (even if parsing succeeded), try repair!
        if (!success) {
             try {
                const repairedContent = repairXML(fileContent);
                if (repairedContent !== fileContent) {
                  const dataRepaired = parser.parse(repairedContent);
                  logs.push({ type: 'warning', file, message: 'XML parsed but missing keys. Attempting automatic repair...' });
                  
                  // SECOND ATTEMPT
                  const successRepaired = await processParsedData(dataRepaired, file, logs, summary, true);
                  
                  if (successRepaired) {
                      logs.push({ type: 'success', file, message: 'Repair successful! Record extracted.' });
                      continue; 
                  }
                }
                
                // THIRD ATTEMPT: Aggressive text extraction (for severely corrupted files)
                logs.push({ type: 'warning', file, message: 'Standard parsing failed. Attempting aggressive text extraction...' });
                const extractedProducts = aggressiveTextExtract(fileContent);
                
                if (extractedProducts.length > 0) {
                    logs.push({ type: 'success', file, message: `Aggressive extraction found ${extractedProducts.length} products!` });
                    
                    let insertedCount = 0;
                    let duplicateCount = 0;
                    
                    for (const product of extractedProducts) {
                        const existing = await ProductMaster.findOne({ productCode: product.productCode.trim() });
                        if (existing) {
                            duplicateCount++;
                        } else {
                            await ProductMaster.create({
                                productCode: product.productCode.trim(),
                                productName: product.productName,
                                masterCardNumber: product.masterCardNumber,
                                department: product.department,
                                effectiveBatchNo: product.effectiveBatchNo,
                                sourceFile: file
                            });
                            insertedCount++;
                        }
                    }
                    
                    summary.recordsFound += extractedProducts.length;
                    summary.inserted += insertedCount;
                    summary.duplicates += duplicateCount;
                    
                    logs.push({ type: 'success', file, message: `Inserted ${insertedCount} new, ${duplicateCount} duplicates from aggressive extraction.` });
                    continue;
                } else {
                    logs.push({ type: 'error', file, message: 'Could not extract any Product Codes. File may be empty or completely corrupted.' });
                    summary.errors++;
                }
             } catch (repairErr) {
                 // Repair parsing failed, try aggressive extraction
                 logs.push({ type: 'warning', file, message: 'Repair failed. Attempting aggressive text extraction...' });
                 
                 try {
                     const extractedProducts = aggressiveTextExtract(fileContent);
                     
                     if (extractedProducts.length > 0) {
                         logs.push({ type: 'success', file, message: `Aggressive extraction found ${extractedProducts.length} products!` });
                         
                         let insertedCount = 0;
                         let duplicateCount = 0;
                         
                         for (const product of extractedProducts) {
                             const existing = await ProductMaster.findOne({ productCode: product.productCode.trim() });
                             if (existing) {
                                 duplicateCount++;
                             } else {
                                 await ProductMaster.create({
                                     productCode: product.productCode.trim(),
                                     productName: product.productName,
                                     masterCardNumber: product.masterCardNumber,
                                     department: product.department,
                                     effectiveBatchNo: product.effectiveBatchNo,
                                     sourceFile: file
                                 });
                                 insertedCount++;
                             }
                         }
                         
                         summary.recordsFound += extractedProducts.length;
                         summary.inserted += insertedCount;
                         summary.duplicates += duplicateCount;
                         
                         logs.push({ type: 'success', file, message: `Inserted ${insertedCount} new, ${duplicateCount} duplicates.` });
                         continue;
                     } else {
                         logs.push({ type: 'error', file, message: 'Aggressive extraction found no products.' });
                         summary.errors++;
                     }
                 } catch (aggErr) {
                     logs.push({ type: 'error', file, message: 'Aggressive extraction failed.', details: String(aggErr) });
                     summary.errors++;
                 }
             }
        }

      } catch (err) {
          // Parsing failed completely. Try aggressive extraction directly
          logs.push({ type: 'warning', file, message: 'XML parsing failed. Attempting aggressive text extraction...' });
          
          try {
              const extractedProducts = aggressiveTextExtract(fileContent);
              
              if (extractedProducts.length > 0) {
                  logs.push({ type: 'success', file, message: `Aggressive extraction found ${extractedProducts.length} products!` });
                  
                  let insertedCount = 0;
                  let duplicateCount = 0;
                  
                  for (const product of extractedProducts) {
                      const existing = await ProductMaster.findOne({ productCode: product.productCode.trim() });
                      if (existing) {
                          duplicateCount++;
                      } else {
                          await ProductMaster.create({
                              productCode: product.productCode.trim(),
                              productName: product.productName,
                              masterCardNumber: product.masterCardNumber,
                              department: product.department,
                              effectiveBatchNo: product.effectiveBatchNo,
                              sourceFile: file
                          });
                          insertedCount++;
                      }
                  }
                  
                  summary.recordsFound += extractedProducts.length;
                  summary.inserted += insertedCount;
                  summary.duplicates += duplicateCount;
                  
                  logs.push({ type: 'success', file, message: `Inserted ${insertedCount} new, ${duplicateCount} duplicates.` });
                  continue;
              } else {
                  console.error(`Error processing file ${file}:`, err);
                  logs.push({ type: 'error', file, message: 'Invalid XML and aggressive extraction found no products.', details: String(err) });
                  summary.errors++;
              }
          } catch (aggErr) {
              console.error(`Error processing file ${file}:`, err);
              logs.push({ type: 'error', file, message: 'All extraction methods failed.', details: String(err) });
              summary.errors++;
          }
      }
    }
    
    const duration = Date.now() - start;
    logs.push({ type: 'info', message: `Scan completed in ${duration}ms.` });

    // Fetch the latest data to show in the table (limited to 50 for now or sorted by new)
    const latestData = await ProductMaster.find().sort({ createdAt: -1 }).limit(5000);

    return NextResponse.json({
        summary,
        logs,
        data: latestData
    });

  } catch (error) {
    console.error('Fatal API Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: String(error) },
      { status: 500 }
    );
  }
}

export async function GET() {
  try {
    await connectToDatabase();
    // Fetch latest data (limit to 5000 for performance)
    const data = await ProductMaster.find().sort({ createdAt: -1 }).limit(5000);
    return NextResponse.json({ data });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch stored data', details: String(error) }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await connectToDatabase();
    await ProductMaster.deleteMany({});
    return NextResponse.json({ message: 'All data cleared successfully' });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to clear data', details: String(error) },
      { status: 500 }
    );
  }
}

// Helper to sanitize/repair common XML issues (Pharma data specific patterns observed)
function repairXML(xml: string): string {
    let fixed = xml;

    // 1. Fix "Missing Start Tag" pattern: >Content</TAG> -> <TAG>Content</TAG>
    fixed = fixed.replace(/>([^<]+)<\/([a-zA-Z0-9_\-\.]+)>[\s\n]*$/gm, '<$2>$1</$2>');
    fixed = fixed.replace(/>([^<]+)<\/([a-zA-Z0-9_\-\.]+)>/g, (match, content, tagName) => {
         return `<${tagName}>${content}</${tagName}>`;
    });

    // 2. Remove stray ">"
    fixed = fixed.replace(/<\/([a-zA-Z0-9_\-\.]+)>>/g, '</$1>');

    // 3. Fix unescaped ampersands
    fixed = fixed.replace(/&(?!(amp|lt|gt|quot|apos|#\d+);)/g, '&amp;');

    // 4. Fix broken tags at end of lines
    fixed = fixed.replace(/<\/([a-zA-Z0-9]+)$/gm, '</$1>');

    return fixed;
}

// AGGRESSIVE TEXT-BASED EXTRACTION for severely corrupted XML files
// This bypasses XML parsing and uses regex to find individual tag values
interface ExtractedProduct {
    productCode: string;
    productName?: string;
    masterCardNumber?: string;
    department?: string;
    effectiveBatchNo?: string;
}

function aggressiveTextExtract(content: string): ExtractedProduct[] {
    const products: ExtractedProduct[] = [];
    
    // Field mappings for this specific XML structure
    // The user's file uses: ITMCODE, GENERICNM, MCADNO, ITMGROUP
    const TAG_MAPPINGS = {
        productCode: ['ITMCODE', 'PRODCODE', 'ProductCode', 'ITEMCODE'],
        productName: ['ITMNAME', 'GENERICNM', 'PRODNAME', 'ProductName', 'PNAME', 'ITEMNAME'],
        masterCardNumber: ['MCADNO', 'MASTERCARDNO', 'MasterCardNo', 'MCNO'],
        department: ['ITMGROUP', 'DEPT', 'Department', 'CATEGORY'],
        effectiveBatchNo: ['PRIZEEFF', 'EFFBATCHNO', 'EFFBNO', 'EffectiveBatchNo', 'BATCHNO'],
    };

    // Helper to extract all values for a set of possible tag names
    // Returns a Map with position -> value, including empty values as empty strings
    function extractAllValuesWithEmpty(tagNames: string[]): Map<number, string> {
        const results = new Map<number, string>();
        for (const tag of tagNames) {
            // Match both empty tags and tags with content
            const regex = new RegExp(`<${tag}>([^<]*)</${tag}>`, 'gi');
            let match;
            while ((match = regex.exec(content)) !== null) {
                const value = match[1].trim();
                // Store ALL matches including empty strings - we need to know when a tag exists but is empty
                results.set(match.index, value);
            }
        }
        return results;
    }

    // Helper to extract only non-empty values (for fields where empty = no value)
    function extractAllValues(tagNames: string[]): Map<number, string> {
        const results = new Map<number, string>();
        for (const tag of tagNames) {
            const regex = new RegExp(`<${tag}>([^<]*)</${tag}>`, 'gi');
            let match;
            while ((match = regex.exec(content)) !== null) {
                const value = match[1].trim();
                if (value) {
                    results.set(match.index, value);
                }
            }
        }
        return results;
    }

    // Extract all product codes first - these are our anchors
    const productCodes = extractAllValues(TAG_MAPPINGS.productCode);
    const productNames = extractAllValues(TAG_MAPPINGS.productName);
    const masterCardNumbers = extractAllValues(TAG_MAPPINGS.masterCardNumber);
    const departments = extractAllValues(TAG_MAPPINGS.department);
    // For effectiveBatchNo, we need to track BOTH empty and non-empty values
    // because an empty tag means explicitly null, not "look for another value nearby"
    const effectiveBatchNos = extractAllValuesWithEmpty(TAG_MAPPINGS.effectiveBatchNo);

    // For each product code, find the nearest matching fields
    // We assume fields are within ~5000 characters of each other in a record
    const PROXIMITY_THRESHOLD = 5000;

    const codePositions = Array.from(productCodes.keys()).sort((a, b) => a - b);

    for (let i = 0; i < codePositions.length; i++) {
        const codePos = codePositions[i];
        const nextCodePos = codePositions[i + 1] || content.length;
        const prevCodePos = codePositions[i - 1] || 0;
        
        // Range for fields that come AFTER the product code (like productName, department, etc.)
        const forwardRange = { start: codePos, end: Math.min(codePos + PROXIMITY_THRESHOLD, nextCodePos) };
        
        // Range for fields that come BEFORE the product code (like PRIZEEFF/effectiveBatchNo)
        // Search backwards from the current product code to the previous product code (or start of file)
        const backwardRange = { start: Math.max(codePos - PROXIMITY_THRESHOLD, prevCodePos), end: codePos };

        const product: ExtractedProduct = {
            productCode: productCodes.get(codePos)!,
        };

        // Find nearest field values within FORWARD range (fields that come after ITMCODE)
        for (const [pos, val] of productNames) {
            if (pos > forwardRange.start && pos < forwardRange.end) {
                product.productName = val;
                break;
            }
        }
        for (const [pos, val] of masterCardNumbers) {
            if (pos > forwardRange.start && pos < forwardRange.end) {
                product.masterCardNumber = val;
                break;
            }
        }
        for (const [pos, val] of departments) {
            if (pos > forwardRange.start && pos < forwardRange.end) {
                product.department = val;
                break;
            }
        }
        
        // For effectiveBatchNo (PRIZEEFF), search BACKWARDS from the product code
        // The PRIZEEFF tag appears BEFORE the ITMCODE in the XML structure
        // Find the CLOSEST PRIZEEFF tag that comes BEFORE this product code
        let closestEffBatchPos = -1;
        let closestEffBatchVal: string | undefined = undefined;
        for (const [pos, val] of effectiveBatchNos) {
            // Look for PRIZEEFF within the backward range (before this product code, after previous product code)
            if (pos > backwardRange.start && pos < backwardRange.end) {
                // Find the one closest to the current product code (i.e., highest position before codePos)
                if (closestEffBatchPos === -1 || pos > closestEffBatchPos) {
                    closestEffBatchPos = pos;
                    closestEffBatchVal = val;
                }
            }
        }
        // Only set effectiveBatchNo if a tag was found AND it has a non-empty value
        if (closestEffBatchVal) {
            product.effectiveBatchNo = closestEffBatchVal;
        }
        // If closestEffBatchVal is empty string, effectiveBatchNo remains undefined (correctly null)

        products.push(product);
    }

    return products;
}

// Extraction Logic Helper
// Returns true if successful, false if critical fields (Product Code) missing
async function processParsedData(data: any, file: string, logs: LogEntry[], summary: ScanSummary, isRetry: boolean = false): Promise<boolean> {
        // Sentinel value to indicate "found the key but value was empty"
        const FOUND_EMPTY = Symbol('FOUND_EMPTY');
        
        // Recursive function to search for keys in a flexible way
        // Returns: undefined = not found, FOUND_EMPTY = found but empty, string = found with value
        const findValue = (obj: any, targetKeys: string[]): string | undefined | typeof FOUND_EMPTY => {
             if (!obj) return undefined;
             if (Array.isArray(obj)) {
                 for (const item of obj) {
                     const result = findValue(item, targetKeys);
                     // If we found the key (even if empty), stop searching
                     if (result !== undefined) return result;
                 }
                 return undefined;
             }
             if (typeof obj !== 'object') return undefined; 

             const keys = Object.keys(obj);
             
             // First pass: Check for direct match
             for (const key of keys) {
                 const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
                 for(const target of targetKeys) {
                     const normalizedTarget = target.toLowerCase().replace(/[^a-z0-9]/g, '');
                     if (normalizedKey.includes(normalizedTarget)) {
                         const val = obj[key];
                         if (typeof val === 'string') {
                             const trimmed = val.trim();
                             // Return FOUND_EMPTY for empty strings to indicate we found the key
                             return trimmed === '' ? FOUND_EMPTY : trimmed;
                         }
                         if (typeof val === 'number') return String(val).trim();
                         if (val && typeof val === 'object' && '#text' in val) {
                             const trimmed = String(val['#text']).trim();
                             return trimmed === '' ? FOUND_EMPTY : trimmed;
                         }
                         // For empty object/null values, treat as found but empty
                         if (val === null || val === undefined || (typeof val === 'object' && Object.keys(val).length === 0)) {
                             return FOUND_EMPTY;
                         }
                         // Fallback for objects that might contain the value directly if stringified
                         // or return undefined to let recursion find deeper value
                     }
                 }
             }

             // Second pass: Recurse
             for (const key of keys) {
                 if (typeof obj[key] === 'object') {
                     const found = findValue(obj[key], targetKeys);
                     // If we found the key (even if empty), stop searching
                     if (found !== undefined) return found;
                 }
             }
             return undefined;
        };

        const extractField = (keys: string[]) => {
            const val = findValue(data, keys);
            // FOUND_EMPTY means the key was found but value was empty - return undefined
            if (val === FOUND_EMPTY) return undefined;
            if (val && typeof val === 'string') return val.replace(/^"|"$/g, '').trim() || undefined;
            return undefined;
        };


        let productCode = extractField(FIELD_MAPPINGS.productCode);
        const productName = extractField(FIELD_MAPPINGS.productName);
        const masterCardNumber = extractField(FIELD_MAPPINGS.masterCardNumber);
        const department = extractField(FIELD_MAPPINGS.department);
        const effectiveBatchNo = extractField(FIELD_MAPPINGS.effectiveBatchNo);

        if (productCode && productCode.includes(':')) {
             productCode = productCode.split(':').pop()?.trim();
        }
        if (typeof productCode !== 'string') productCode = undefined;

        if (!productCode) {
            // Only log error if this is a retry (meaning repair failed) or if we don't plan to retry outside
            if (isRetry) {
                 logs.push({ type: 'error', file, message: 'Could not extract Product Code even after repair. Skipping.' });
                 summary.errors++;
            }
            return false;
        }

        if (!effectiveBatchNo) {
             logs.push({ type: 'warning', file, message: `Product Code ${productCode}: Effective Batch No missing.` });
        }

        summary.recordsFound++;

        const existing = await ProductMaster.findOne({ productCode });

        if (existing) {
            logs.push({ type: 'duplicate', file, message: `Product Code ${productCode} ignored (duplicate).` });
            summary.duplicates++;
        } else {
            await ProductMaster.create({
                productCode,
                productName,
                masterCardNumber,
                department,
                effectiveBatchNo,
                sourceFile: file
            });
            logs.push({ type: 'success', file, message: `Product Code ${productCode} inserted.` });
            summary.inserted++;
        }
        return true;
}
