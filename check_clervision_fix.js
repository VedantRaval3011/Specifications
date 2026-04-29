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
      
      // Find CLER VISION product
      const clerVision = json.products.find(p => 
        p.productName.toLowerCase().includes('cler vision')
      );
      
      output.push('=== CLER VISION PRODUCT AFTER FIX ===');
      if (clerVision) {
        output.push('Product Code: ' + clerVision.productCode);
        output.push('Product Name: ' + clerVision.productName);
        output.push('MFC Code: ' + (clerVision.mfcCode || '(STILL EMPTY)'));
        output.push('MFC Name: ' + (clerVision.mfcName || '(STILL EMPTY)'));
        output.push('Status: ' + clerVision.status);
      } else {
        output.push('Product not found!');
      }
      
      // Also check CIPROCON INDIANA to make sure it's still working
      const indiana = json.products.find(p => 
        p.productName.toLowerCase().includes('indiana') &&
        p.productName.toLowerCase().includes('ciprocon')
      );
      
      output.push('\n=== CIPROCON INDIANA (should still work) ===');
      if (indiana) {
        output.push('MFC Code: ' + (indiana.mfcCode || '(EMPTY)'));
        output.push('MFC Name: ' + (indiana.mfcName || '(EMPTY)'));
      }
      
      fs.writeFileSync('clervision_after_fix.txt', output.join('\n'));
      console.log('Output written to clervision_after_fix.txt');
    } catch (e) {
      fs.writeFileSync('clervision_after_fix.txt', 'Error: ' + e.message);
      console.log('Error:', e);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
});

req.write(postData);
req.end();
