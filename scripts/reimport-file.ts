
import * as fs from 'fs';
import * as path from 'path';
import mongoose from 'mongoose';
import { connectToDatabase } from '../src/lib/db';
import { DocxSpec } from '../src/models/DocxSpec';
import { parseDocxFile } from '../src/lib/docxParser';

async function main() {
  await connectToDatabase();
  console.log('Connected to DB.');

  const filePath = path.join(__dirname, '../files/5. BIMATOPROST OPHTHALMIC SOLUTION_FP SPEC_SPFBM044G1D-4.docx');
  const buffer = fs.readFileSync(filePath);

  console.log('Parsing file...');
  let result;
  try {
    result = await parseDocxFile(buffer as any); // Type assertion to bypass Buffer/NonSharedBuffer mismatch
    console.log('Parse complete. Product:', result.productCode, 'MFC No:', result.mfcNo);
  } catch (parseErr) {
    console.error('Parse error:', parseErr);
    throw parseErr;
  }
  
  // if (!result.wouldImport) { ... } // Removed wouldImport check as it's not in the interface

  const docData = {
    productCode: result.productCode,
    productName: result.productName,
    mfcName: result.mfcName || result.productName, // priority to specific MFC Name
    mfcNo: result.mfcNo,
    specificationNo: result.specificationNo,
    versionNo: result.versionNo,
    supersedesNo: result.supersedesNo,
    effectiveDate: result.effectiveDate,
    reviewDate: result.reviewDate,
    department: result.department,
    reference: result.reference,
    pageNo: result.pageNo,
    content: result.rawText, // Only strictly needed if we store raw content
    fileName: path.basename(filePath),
    processedAt: new Date()
  };

  console.log('Upserting record for:', docData.productCode);

  const keyFields = {
    productCode: docData.productCode,
    specificationNo: docData.specificationNo
  };

  try {
    const updated = await DocxSpec.findOneAndUpdate(
      keyFields, 
      docData, 
      { upsert: true, new: true, runValidators: true }
    );
    console.log('Record upserted successfully:', updated?._id);
  } catch(dbErr) {
    console.error('DB Error:', dbErr);
    throw dbErr;
  }
  process.exit(0);
}

main().catch(err => {
  const logFile = path.join(__dirname, '../reimport_log.txt');
  fs.writeFileSync(logFile, `Error: ${err.message}\n${err.stack}`);
  console.error('Error logged to reimport_log.txt');
  process.exit(1);
});
