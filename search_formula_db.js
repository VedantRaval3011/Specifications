const dotenv = require('dotenv');
const path = require('path');
dotenv.config({ path: path.join(__dirname, '.env.local') });

const mongoose = require('mongoose');
const fs = require('fs');

async function searchFormula() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');
    
    const db = mongoose.connection.db;
    const formulasCollection = db.collection('formulas');
    
    const output = [];
    
    // Search for CLER or CV150 in formulas
    output.push('=== Searching for CLER or CV150 in formulas ===');
    
    const clerFormulas = await formulasCollection.find({
      $or: [
        { 'masterFormulaDetails.productName': { $regex: 'cler', $options: 'i' } },
        { 'masterFormulaDetails.productCode': { $regex: 'CV150', $options: 'i' } },
        { 'masterFormulaDetails.productCode': { $regex: 'cv150', $options: 'i' } }
      ]
    }).toArray();
    
    output.push('Found formulas matching CLER or CV150: ' + clerFormulas.length);
    for (const f of clerFormulas) {
      const d = f.masterFormulaDetails;
      output.push(`MFC: ${d.masterCardNo} | Product: ${d.productName} | Code: ${d.productCode}`);
    }
    
    // Search for CARMELLOSE which is what CLER VISION likely is
    output.push('\n=== Searching for CARMELLOSE in formulas ===');
    
    const carmelloseFormulas = await formulasCollection.find({
      'masterFormulaDetails.productName': { $regex: 'carmellose', $options: 'i' }
    }).limit(15).toArray();
    
    output.push('Found formulas matching CARMELLOSE: ' + carmelloseFormulas.length);
    for (const f of carmelloseFormulas) {
      const d = f.masterFormulaDetails;
      output.push(`MFC: ${d.masterCardNo} | Product: ${d.productName} | Code: ${d.productCode}`);
    }
    
    // Search for artificial tears / lubricant formulas
    output.push('\n=== All formula MFC codes containing DCS (typically CARMELLOSE SODIUM formulas) ===');
    
    const dcsFormulas = await formulasCollection.find({
      'masterFormulaDetails.masterCardNo': { $regex: 'DCS', $options: 'i' }
    }).toArray();
    
    output.push('Found formulas with DCS in MFC: ' + dcsFormulas.length);
    for (const f of dcsFormulas.slice(0, 20)) {
      const d = f.masterFormulaDetails;
      output.push(`MFC: ${d.masterCardNo} | Product: ${d.productName} | Code: ${d.productCode}`);
    }
    
    fs.writeFileSync('formula_search_db.txt', output.join('\n'));
    console.log('Output written to formula_search_db.txt');
    
    await mongoose.connection.close();
  } catch (error) {
    console.error('Error:', error);
    fs.writeFileSync('formula_search_db.txt', 'Error: ' + error.message);
  }
}

searchFormula();
