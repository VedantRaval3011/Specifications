
import mongoose from 'mongoose';
import * as fs from 'fs';
import * as path from 'path';

// Minimal Schema Definition to avoid import issues
const DocxSpecSchema = new mongoose.Schema(
  {
    mfcName: { type: String },
    mfcNo: { type: String, index: true },
    productCode: { type: String, index: true },
    productName: { type: String },
    fileName: { type: String, required: true },
    parsedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const DocxSpec = mongoose.models.DocxSpec || mongoose.model('DocxSpec', DocxSpecSchema);

async function checkData() {
  try {
    // Hardcoded connection string from .env example or standard local
    await mongoose.connect('mongodb://127.0.0.1:27017/formula-master');
    console.log('Connected to DB.');
    
    // Check XYLOMETAZOLINE
    console.log('Searching for XYLOMETAZOLINE...');
    const specs = await DocxSpec.find({ 
      productName: { $regex: /BIMATOPROST/i } 
    }).limit(1);

    if (specs.length === 0) {
      console.log('No XYLOMETAZOLINE record found.');
    } else {
      specs.forEach(s => {
        console.log('Record found:');
        console.log('File:', s.fileName);
        console.log('Product:', s.productName);
        console.log('MFC No:', s.mfcNo || 'MISSING');
      });
    }

    // Count
    const countWithMfcNo = await DocxSpec.countDocuments({ mfcNo: { $exists: true, $ne: '' } });
    console.log(`Total records with mfcNo: ${countWithMfcNo}`);

    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

checkData();
