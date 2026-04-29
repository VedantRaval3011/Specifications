
import Link from 'mongoose';
import * as fs from 'fs';
import * as path from 'path';
import { connectToDatabase } from '../src/lib/db';
import { DocxSpec } from '../src/models/DocxSpec';
import { Formula } from '../src/models/Formula';

async function main() {
  try {
    await connectToDatabase();
    console.log('Connected to DB.');

    // Fetch all Reference MFCs from Formula collection
    const formulas = await Formula.find({}, { 'masterFormulaDetails.masterCardNo': 1, 'masterFormulaDetails.productCode': 1, 'masterFormulaDetails.productName': 1 });
    const formulaMap = new Map();
    formulas.forEach(f => {
      const mfc = f.masterFormulaDetails.masterCardNo?.trim();
      if (mfc) {
        formulaMap.set(mfc, {
          productCode: f.masterFormulaDetails.productCode,
          productName: f.masterFormulaDetails.productName
        });
      }
    });

    console.log(`Found ${formulaMap.size} unique MFCs in Formula Schema.`);

    // Fetch all Extracted MFCs from DocxSpec collection
    const specs = await DocxSpec.find({}, { mfcNo: 1 });
    const extractedMfcs = new Set(specs.map(s => s.mfcNo?.trim()).filter(Boolean));

    console.log(`Found ${extractedMfcs.size} extracted MFCs in DocxSpec.`);

    // Compare
    const missingMfcs: string[] = [];
    for (const [mfc, details] of formulaMap.entries()) {
      if (!extractedMfcs.has(mfc)) {
        missingMfcs.push(`${mfc} (Product: ${details.productCode} - ${details.productName})`);
      }
    }

    console.log('\n--- Missing MFCs (In Schema but NOT Extracted) ---');
    if (missingMfcs.length === 0) {
      console.log('All MFCs from Schema are present in Extracted Data!');
    } else {
      console.log(`Count: ${missingMfcs.length}`);
      // Write to file
      const outputPath = path.join(__dirname, '../missing_mfcs.json');
      fs.writeFileSync(outputPath, JSON.stringify(missingMfcs, null, 2));
      console.log(`Missing list saved to: ${outputPath}`);
      
      // Preview
      missingMfcs.slice(0, 10).forEach(m => console.log(m));
      if (missingMfcs.length > 10) console.log(`... see missing_mfcs.json for full list.`);
    }

    process.exit(0);
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

main();
