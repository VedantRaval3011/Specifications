const http = require('http');
const fs = require('fs');

const postData = JSON.stringify({
  action: 'get-batch-data'
});

const options = {
  hostname: 'localhost',
  port: 3000,
  path: '/api/batch-docx',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(postData)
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
      
      // Find all CARMELLOSE products
      const carmelloseProducts = json.products.filter(p => 
        p.mfcName && p.mfcName.toLowerCase().includes('carmellose')
      );
      
      output.push('=== Products with CARMELLOSE in MFC Name ===');
      output.push('Count: ' + carmelloseProducts.length);
      for (const p of carmelloseProducts.slice(0, 15)) {
        output.push('');
        output.push('Product: ' + p.productName);
        output.push('MFC Code: ' + p.mfcCode);
        output.push('MFC Name: ' + p.mfcName);
      }
      
      // Group by MFC code
      output.push('\n=== CARMELLOSE MFC codes ===');
      const mfcCodes = new Map();
      for (const p of carmelloseProducts) {
        if (!mfcCodes.has(p.mfcCode)) {
          mfcCodes.set(p.mfcCode, { name: p.mfcName, products: [] });
        }
        mfcCodes.get(p.mfcCode).products.push(p.productName);
      }
      
      for (const [code, data] of mfcCodes) {
        output.push(`${code}: ${data.name} (${data.products.length} products)`);
        output.push(`  Examples: ${data.products.slice(0, 3).join(', ')}`);
      }
      
      fs.writeFileSync('carmellose_debug.txt', output.join('\n'));
      console.log('Output written to carmellose_debug.txt');
    } catch (e) {
      fs.writeFileSync('carmellose_debug.txt', 'Error: ' + e.message);
      console.log('Error:', e);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
});

req.write(postData);
req.end();
