const http = require('http');
const fs = require('fs');

// First, get the Formula data to see what CIPROCON products have MFC codes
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
      
      // Show ALL CIPROCON eye/ear products
      const ciproconProducts = json.products.filter(p => 
        p.productName.toLowerCase().includes('ciprocon') && 
        p.productName.toLowerCase().includes('eye') &&
        p.productName.toLowerCase().includes('ear')
      );
      output.push('=== ALL CIPROCON EYE/EAR products ===');
      output.push('Count: ' + ciproconProducts.length);
      for (const p of ciproconProducts) {
        output.push('Product Code: ' + p.productCode);
        output.push('Product Name: ' + p.productName);
        output.push('MFC Code: ' + (p.mfcCode || '(EMPTY)'));
        output.push('Test Type: ' + p.testType);
        output.push('');
      }
      
      // Look for the specific INDIANA product
      const indianaProduct = json.products.find(p => 
        p.productName.toLowerCase().includes('indiana') &&
        p.productName.toLowerCase().includes('ciprocon')
      );
      
      if (indianaProduct) {
        output.push('\n=== SPECIFIC INDIANA PRODUCT ===');
        output.push(JSON.stringify(indianaProduct, null, 2));
      }
      
      // Show products that have MFC and EYE/EAR
      const eyeEarWithCiproMfc = json.products.filter(p => 
        p.mfcCode && 
        (p.mfcName?.toLowerCase().includes('ciprofloxacin') || 
         p.productName.toLowerCase().includes('ciprocon'))
      );
      output.push('\n=== Products with CIPROCON/CIPROFLOXACIN that have MFC ===');
      output.push('Count: ' + eyeEarWithCiproMfc.length);
      for (const p of eyeEarWithCiproMfc.slice(0, 20)) {
        output.push(`${p.productCode}: ${p.productName} -> MFC: ${p.mfcCode}`);
      }
      
      fs.writeFileSync('ciprocon_debug.txt', output.join('\n'));
      console.log('Output written to ciprocon_debug.txt');
    } catch (e) {
      fs.writeFileSync('ciprocon_debug.txt', 'Error: ' + e);
      console.log('Error:', e);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
});

req.write(postData);
req.end();
