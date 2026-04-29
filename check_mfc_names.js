const http = require('http');
const fs = require('fs');

// We need to query the formula/formula-search API or directly check the formulas
// Let's create a script that searches the MongoDB formulas collection

const postData = JSON.stringify({
  action: 'search-formula',
  query: 'cler'
});

// Try hitting a formula API endpoint, or we need to manually search formulas
// Let's check the files folder for any formula-related files

// Actually, let's check all the MFC formula names to see what might match CLER VISION
// CLER VISION might be a brand name for something else

// Let me get all unique MFC names from the batch-docx API
const postData2 = JSON.stringify({
  action: 'get-batch-data'
});

const options = {
  hostname: 'localhost',
  port: 3000,
  path: '/api/batch-docx',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(postData2)
  }
};

const req = http.request(options, (res) => {
  let data = '';

  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    try {
      const json = JSON.parse(data);
      const output = [];
      
      // Get all unique MFC names
      const mfcNames = new Set();
      for (const p of json.products) {
        if (p.mfcName) mfcNames.add(p.mfcName);
      }
      
      output.push('=== All unique MFC Names ===');
      output.push('Count: ' + mfcNames.size);
      
      // Look for any eye drop related MFCs
      const eyeDropMfcs = Array.from(mfcNames).filter(name => 
        name.toLowerCase().includes('eye') || 
        name.toLowerCase().includes('ophthalmic') ||
        name.toLowerCase().includes('lubricant')
      );
      
      output.push('\n=== Eye drop related MFC Names ===');
      for (const name of eyeDropMfcs) {
        output.push('- ' + name);
      }
      
      // Look for carboxymethyl or CMC (common in artificial tears like Cler Vision)
      const cmcMfcs = Array.from(mfcNames).filter(name => 
        name.toLowerCase().includes('carboxymethyl') || 
        name.toLowerCase().includes('cmc') ||
        name.toLowerCase().includes('sodium') ||
        name.toLowerCase().includes('lubric') ||
        name.toLowerCase().includes('tear')
      );
      
      output.push('\n=== CMC/Lubricant/Tear related MFC Names ===');
      for (const name of cmcMfcs) {
        output.push('- ' + name);
      }
      
      fs.writeFileSync('mfc_names_debug.txt', output.join('\n'));
      console.log('Output written to mfc_names_debug.txt');
    } catch (e) {
      fs.writeFileSync('mfc_names_debug.txt', 'Error: ' + e.message);
      console.log('Error:', e);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
});

req.write(postData2);
req.end();
