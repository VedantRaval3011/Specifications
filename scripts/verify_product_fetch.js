const http = require('http');

const options = {
  hostname: 'localhost',
  port: 3000,
  path: '/api/product-master/fetch',
  method: 'POST',
};

const req = http.request(options, (res) => {
  let data = '';

  res.on('data', (chunk) => {
    data += chunk;
  });

  res.on('end', () => {
    console.log('Status Code:', res.statusCode);
    try {
        const json = JSON.parse(data);
        console.log('Response:', JSON.stringify(json, null, 2));
    } catch (e) {
        console.log('Raw Response:', data);
    }
  });
});

req.on('error', (error) => {
  console.error('Error:', error);
});

req.end();
