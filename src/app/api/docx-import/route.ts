import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { DocxSpec, generateUniqueKey, IDocxSpec } from '@/models/DocxSpec';
import { parseDocxFile, listDocxFiles, getFilePath } from '@/lib/docxParser';
import path from 'path';

interface ImportResult {
  success: boolean;
  totalFiles: number;
  imported: number;
  skipped: number;
  errors: number;
  errorDetails: string[];
}

/**
 * POST /api/docx-import
 * Parse all DOCX files and store in MongoDB
 */
export async function POST() {
  try {
    await connectToDatabase();

    const filesDir = path.join(process.cwd(), 'files');
    const docxFileNames = listDocxFiles(filesDir);
    
    const result: ImportResult = {
      success: true,
      totalFiles: docxFileNames.length,
      imported: 0,
      skipped: 0,
      errors: 0,
      errorDetails: [],
    };

    // Process files in batches
    const batchSize = 20;
    
    for (let i = 0; i < docxFileNames.length; i += batchSize) {
      const batch = docxFileNames.slice(i, i + batchSize);
      
      const batchResults = await Promise.allSettled(
        batch.map(async (fileName) => {
          try {
            const filePath = getFilePath(filesDir, fileName);
            const extractedData = await parseDocxFile(filePath);
            
            // Generate unique key
            const uniqueKey = generateUniqueKey(
              extractedData.mfcNo,
              extractedData.productCode,
              extractedData.specificationNo
            );
            
            // Skip if no meaningful data
            if (uniqueKey === '||') {
              return { status: 'skipped', fileName, reason: 'no_data' };
            }
            
            // Prepare document
            const docData: Partial<IDocxSpec> = {
              mfcName: extractedData.mfcName || extractedData.productName,
              mfcNo: extractedData.mfcNo,
              productCode: extractedData.productCode,
              productName: extractedData.productName,
              specificationNo: extractedData.specificationNo,
              reference: extractedData.reference,
              versionNo: extractedData.versionNo,
              supersedesNo: extractedData.supersedesNo,
              effectiveDate: extractedData.effectiveDate,
              reviewDate: extractedData.reviewDate,
              department: extractedData.department,
              pageNo: extractedData.pageNo,
              genericName: extractedData.genericName,
              fileName,
              parsedAt: new Date(),
              uniqueKey,
            };
            
            // Try to upsert (update if exists, insert if new)
            try {
              // Use findOneAndUpdate with upsert: true
              await DocxSpec.findOneAndUpdate(
                { uniqueKey: docData.uniqueKey }, // filter by unique key
                docData,                          // update with new data
                { upsert: true, new: true, runValidators: true } 
              );
              return { status: 'imported', fileName };
            } catch (err: unknown) {
              // Just in case of other errors
              throw err;
            }
          } catch (error) {
            return { 
              status: 'error', 
              fileName, 
              error: error instanceof Error ? error.message : 'Unknown error' 
            };
          }
        })
      );
      
      // Count results
      for (const r of batchResults) {
        if (r.status === 'fulfilled') {
          const val = r.value;
          if (val.status === 'imported') {
            result.imported++;
          } else if (val.status === 'skipped') {
            result.skipped++;
          } else if (val.status === 'error') {
            result.errors++;
            result.errorDetails.push(`${val.fileName}: ${val.error}`);
          }
        } else {
          result.errors++;
          result.errorDetails.push(`Batch error: ${r.reason}`);
        }
      }
      
      console.log(`Processed ${Math.min(i + batchSize, docxFileNames.length)}/${docxFileNames.length} files`);
    }
    
    console.log(`Import complete: ${result.imported} imported, ${result.skipped} skipped, ${result.errors} errors`);
    
    return NextResponse.json(result);

  } catch (error) {
    console.error('DOCX Import Error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error occurred' 
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/docx-import
 * Get all stored DOCX specifications from MongoDB
 */
export async function GET() {
  try {
    await connectToDatabase();
    
    const records = await DocxSpec.find({})
      .sort({ parsedAt: -1 })
      .lean();
    
    return NextResponse.json({
      success: true,
      totalRecords: records.length,
      records,
    });

  } catch (error) {
    console.error('DOCX Data Fetch Error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error occurred' 
      },
      { status: 500 }
    );
  }
}
