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
      
      // Search for products with similar patterns (artificial tears)
      // Look for EVE, VISION, FRESH patterns
      const eyeDropPatterns = json.products.filter(p => {
        const name = p.productName.toLowerCase();
        return (
          (name.includes('vision') || name.includes('fresh') || name.includes('clear')) &&
          (name.includes('eye') || name.includes('drop') || name.includes('10ml') || name.includes('5ml'))
        );
      });
      
      output.push('=== Products with VISION/FRESH/CLEAR and eye drop patterns ===');
      output.push('Count: ' + eyeDropPatterns.length);
      for (const p of eyeDropPatterns.slice(0, 20)) {
        output.push(`${p.productCode}: ${p.productName} -> MFC: ${p.mfcCode || '(EMPTY)'}`);
      }
      
      // Also check for CV150 product code pattern (same prefix as CLER VISION)
      const cv150Products = json.products.filter(p => 
        p.productCode && p.productCode.startsWith('CV150')
      );
      
      output.push('\n=== Products with CV150 product code prefix ===');
      output.push('Count: ' + cv150Products.length);
      for (const p of cv150Products) {
        output.push(`${p.productCode}: ${p.productName} -> MFC: ${p.mfcCode || '(EMPTY)'}`);
      }
      
      fs.writeFileSync('vision_patterns.txt', output.join('\n'));
      console.log('Output written to vision_patterns.txt');
    } catch (e) {
      fs.writeFileSync('vision_patterns.txt', 'Error: ' + e.message);
      console.log('Error:', e);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
});

req.write(postData);
req.end();
