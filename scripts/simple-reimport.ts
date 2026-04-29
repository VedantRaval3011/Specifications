
import * as fs from 'fs';
import * as path from 'path';
import { connectToDatabase } from '../src/lib/db';
import { DocxSpec } from '../src/models/DocxSpec';
import { parseDocxFile } from '../src/lib/docxParser';

async function main() {
  try {
    await connectToDatabase();
    console.log('Connected to DB.');

    const filePath = path.join(__dirname, '../files/5. BIMATOPROST OPHTHALMIC SOLUTION_FP SPEC_SPFBM044G1D-4.docx');
    const buffer = fs.readFileSync(filePath);

    console.log('Parsing file...');
    const result = await parseDocxFile(filePath);
    console.log('Parsed MFC No:', result.mfcNo);

    const docData = {
      productCode: result.productCode,
      productName: result.productName,
      mfcName: result.mfcName || result.productName,
      mfcNo: result.mfcNo,
      specificationNo: result.specificationNo,
      versionNo: result.versionNo,
      supersedesNo: result.supersedesNo,
      effectiveDate: result.effectiveDate,
      reviewDate: result.reviewDate,
      department: result.department,
      reference: result.reference,
      pageNo: result.pageNo,
      content: result.rawText,
      fileName: path.basename(filePath),
      processedAt: new Date()
    };

    const keyFields = {
      productCode: docData.productCode,
      specificationNo: docData.specificationNo
    };

    const updated = await DocxSpec.findOneAndUpdate(
      keyFields, 
      docData, 
      { upsert: true, new: true, runValidators: true }
    );

    console.log('Upsert successful. ID:', updated?._id);
    process.exit(0);
  } catch (err: any) {
    console.error('Error Message:', err.message);
    process.exit(1);
  }
}

main();
