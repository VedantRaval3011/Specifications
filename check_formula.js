const http = require('http');
const fs = require('fs');

// Query the formula list API to search for CLER VISION related formulas
// Let's hit a formula-related endpoint

// First, let's fetch formula data
const postData = JSON.stringify({});

const options = {
  hostname: 'localhost',
  port: 3000,
  path: '/api/formula-list',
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
      
      output.push('=== Formula List API Response ===');
      output.push('Success: ' + json.success);
      
      if (json.formulas) {
        output.push('Total formulas: ' + json.formulas.length);
        
        // Search for CLER or carmellose
        const clerFormulas = json.formulas.filter(f => {
          const name = (f.masterFormulaDetails?.productName || '').toLowerCase();
          return name.includes('cler') || 
                 name.includes('carmellose') || 
                 name.includes('cmc') ||
                 name.includes('sodium cmc');
        });
        
        output.push('\n=== CLER/Carmellose related formulas ===');
        output.push('Count: ' + clerFormulas.length);
        for (const f of clerFormulas.slice(0, 20)) {
          const d = f.masterFormulaDetails;
          output.push(`MFC: ${d.masterCardNo} | Product: ${d.productName} | Code: ${d.productCode}`);
        }
      } else {
        output.push('No formulas in response');
        output.push('Response keys: ' + Object.keys(json).join(', '));
      }
      
      fs.writeFileSync('formula_search.txt', output.join('\n'));
      console.log('Output written to formula_search.txt');
    } catch (e) {
      fs.writeFileSync('formula_search.txt', 'Error: ' + e.message + '\nData: ' + data.substring(0, 500));
      console.log('Error:', e);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
  fs.writeFileSync('formula_search.txt', 'Request Error: ' + error.message);
});

req.write(postData);
req.end();
