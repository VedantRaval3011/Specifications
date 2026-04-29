const mongoose = require('mongoose');
const http = require('http');

const MONGODB_URI = 'mongodb://localhost:27017/formula-master';

async function resetAndRun() {
  try {
    console.log('Connecting to database...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected.');

    // Drop collection
    try {
      await mongoose.connection.collection('validationresults').drop();
      console.log('Dropped validationresults collection.');
    } catch (e) {
      if (e.code === 26) {
        console.log('Collection validationresults does not exist, nothing to drop.');
      } else {
        throw e;
      }
    }

    await mongoose.disconnect();
    console.log('Disconnected from database.');

    // Trigger validation
    console.log('Triggering validation API...');
    
    // We can't use fetch in older node without flag, better to use http
    const options = {
      hostname: 'localhost',
      port: 3000,
      path: '/api/validate-all',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      }
    };

    const req = http.request(options, (res) => {
      console.log(`API Response Status: ${res.statusCode}`);
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        console.log('Validation complete.');
        // console.log(data); // Uncomment to see full response
      });
    });

    req.on('error', (e) => {
      console.error(`Problem with request: ${e.message}`);
    });

    req.write('{}');
    req.end();

  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  }
}

resetAndRun();
