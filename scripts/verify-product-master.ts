
import connectToDatabase from '../src/lib/db';
import ProductMaster from '../src/models/ProductMaster';

async function verify() {
  await connectToDatabase();
  const count = await ProductMaster.countDocuments();
  console.log(`\n\n[VERIFICATION] Database currently has ${count} records.\n\n`);
  
  if (count > 0) {
      const sample = await ProductMaster.findOne().sort({ createdAt: -1 });
      console.log('Sample Record:', JSON.stringify(sample, null, 2));
  }
}

verify().then(() => process.exit()).catch(console.error);
