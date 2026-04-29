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
      
      // Find CLER VISION products
      const clerVisionProducts = json.products.filter(p => 
        p.productName.toLowerCase().includes('cler vision') ||
        p.productName.toLowerCase().includes('clervision')
      );
      
      output.push('=== CLER VISION products ===');
      output.push('Count: ' + clerVisionProducts.length);
      for (const p of clerVisionProducts) {
        output.push('');
        output.push('Product Code: ' + p.productCode);
        output.push('Product Name: ' + p.productName);
        output.push('MFC Code: ' + (p.mfcCode || '(EMPTY)'));
        output.push('MFC Name: ' + (p.mfcName || '(EMPTY)'));
        output.push('Test Type: ' + p.testType);
        output.push('Status: ' + p.status);
      }
      
      // Search for any product that might match CLER VISION in formula
      // by looking at products with similar MFC names
      const clearVisionLike = json.products.filter(p => 
        p.mfcName && (
          p.mfcName.toLowerCase().includes('clear') ||
          p.mfcName.toLowerCase().includes('cler') ||
          p.mfcName.toLowerCase().includes('vision')
        )
      );
      
      output.push('\n=== Products with CLEAR/CLER/VISION in MFC Name ===');
      output.push('Count: ' + clearVisionLike.length);
      for (const p of clearVisionLike.slice(0, 10)) {
        output.push(`${p.productCode}: ${p.productName} -> MFC: ${p.mfcCode} (${p.mfcName})`);
      }
      
      fs.writeFileSync('clervision_debug.txt', output.join('\n'));
      console.log('Output written to clervision_debug.txt');
    } catch (e) {
      fs.writeFileSync('clervision_debug.txt', 'Error: ' + e.message);
      console.log('Error:', e);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
});

req.write(postData);
req.end();
