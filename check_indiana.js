const http = require('http');
const fs = require('fs');

// Query the API to get the formula data directly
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
      
      // Find CIPROCON Indiana product
      const indianaProduct = json.products.find(p => 
        p.productName.toLowerCase().includes('indiana') &&
        p.productName.toLowerCase().includes('ciprocon')
      );
      
      output.push('=== INDIANA PRODUCT AFTER FIX ===');
      if (indianaProduct) {
        output.push('Product Code: ' + indianaProduct.productCode);
        output.push('Product Name: ' + indianaProduct.productName);
        output.push('MFC Code: ' + (indianaProduct.mfcCode || '(STILL EMPTY)'));
        output.push('MFC Name: ' + (indianaProduct.mfcName || '(STILL EMPTY)'));
        output.push('Status: ' + indianaProduct.status);
      } else {
        output.push('Product not found!');
      }
      
      // Show YEMEN product for comparison
      const yemenProduct = json.products.find(p => 
        p.productName.toLowerCase().includes('yemen') &&
        p.productName.toLowerCase().includes('ciprocon') &&
        p.productName.toLowerCase().includes('eye/ear')
      );
      
      output.push('\n=== YEMEN PRODUCT FOR COMPARISON ===');
      if (yemenProduct) {
        output.push('Product Code: ' + yemenProduct.productCode);
        output.push('Product Name: ' + yemenProduct.productName);
        output.push('MFC Code: ' + (yemenProduct.mfcCode || '(EMPTY)'));
        output.push('MFC Name: ' + (yemenProduct.mfcName || '(EMPTY)'));
      }
      
      fs.writeFileSync('indiana_check.txt', output.join('\n'));
      console.log('Output written to indiana_check.txt');
    } catch (e) {
      fs.writeFileSync('indiana_check.txt', 'Error: ' + e.message);
      console.log('Error:', e);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
});

req.write(postData);
req.end();
