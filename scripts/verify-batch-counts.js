/* eslint-disable no-console */
/**
 * Verifies batch counts directly from MongoDB (no app joins).
 *
 * Logic:
 * - A "batch" is a row in Batch.batches[] with non-empty itemCode and batchNumber (trimmed).
 * - "Special" product codes come from ProductMaster whose productName matches /placebo|media\s*fill|mediafill/i
 * - "Manufactured" = batch rows whose itemCode is in ProductMaster but NOT special
 * - "Special" = batch rows whose itemCode is special
 *
 * Run: node scripts/verify-batch-counts.js
 */

const mongoose = require('mongoose');

const SPECIAL_PATTERN = /placebo|media\s*fill|mediafill/i;

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/formula-master';

const ProductMasterSchema = new mongoose.Schema(
  {
    productCode: { type: String, required: true },
    productName: { type: String },
  },
  { collection: 'productmasters' }
);

const BatchSchema = new mongoose.Schema(
  {
    batches: [
      {
        itemCode: { type: String, required: true },
        batchNumber: { type: String, required: true },
      },
    ],
    totalBatches: { type: Number },
  },
  { collection: 'batches' }
);

async function main() {
  await mongoose.connect(MONGODB_URI, { bufferCommands: false });

  const ProductMaster =
    mongoose.models.__VerifyProductMaster ||
    mongoose.model('__VerifyProductMaster', ProductMasterSchema);
  const Batch =
    mongoose.models.__VerifyBatch || mongoose.model('__VerifyBatch', BatchSchema);

  const productMasters = await ProductMaster.find(
    {},
    { productCode: 1, productName: 1 }
  ).lean();

  const specialCodes = new Set();
  const eligibleCodes = new Set();
  const specialCodesUpper = new Set();
  const eligibleCodesUpper = new Set();

  for (const pm of productMasters) {
    const code = String(pm.productCode || '').trim();
    if (!code) continue;
    const name = String(pm.productName || '').trim();
    const codeUpper = code.toUpperCase();
    if (SPECIAL_PATTERN.test(name)) {
      specialCodes.add(code);
      specialCodesUpper.add(codeUpper);
    } else {
      eligibleCodes.add(code);
      eligibleCodesUpper.add(codeUpper);
    }
  }

  const cursor = Batch.find({}, { batches: 1 }).lean().cursor();

  let rawRows = 0;
  let pmMatchedRows = 0;
  let manufacturedRows = 0;
  let specialRows = 0;
  let blankItemCode = 0;
  let blankBatchNumber = 0;
  let notInProductMaster = 0;
  const unmatchedItemCodes = new Map();
  let pmMatchedRowsCaseInsensitive = 0;
  let manufacturedRowsCaseInsensitive = 0;
  let specialRowsCaseInsensitive = 0;

  for await (const doc of cursor) {
    const list = Array.isArray(doc.batches) ? doc.batches : [];
    for (const it of list) {
      const code = String(it.itemCode || '').trim();
      if (!code) {
        blankItemCode++;
        continue;
      }
      const bn = String(it.batchNumber || '').trim();
      if (!bn) {
        blankBatchNumber++;
        continue;
      }

      rawRows++;

      if (specialCodes.has(code)) {
        pmMatchedRows++;
        specialRows++;
      } else if (eligibleCodes.has(code)) {
        pmMatchedRows++;
        manufacturedRows++;
      } else {
        notInProductMaster++;
        unmatchedItemCodes.set(code, (unmatchedItemCodes.get(code) || 0) + 1);
      }

      // Case-insensitive matching (uppercased)
      const codeUpper = code.toUpperCase();
      if (specialCodesUpper.has(codeUpper)) {
        pmMatchedRowsCaseInsensitive++;
        specialRowsCaseInsensitive++;
      } else if (eligibleCodesUpper.has(codeUpper)) {
        pmMatchedRowsCaseInsensitive++;
        manufacturedRowsCaseInsensitive++;
      }
    }
  }

  console.log('--- Batch verification (DB direct) ---');
  console.log('MONGODB_URI:', MONGODB_URI);
  console.log('ProductMaster codes:', eligibleCodes.size + specialCodes.size);
  console.log('  eligible (manufactured):', eligibleCodes.size);
  console.log('  special:', specialCodes.size);
  console.log('');
  console.log('Batch rows (trimmed, non-empty):', rawRows);
  console.log('  matched to ProductMaster:', pmMatchedRows);
  console.log('    manufactured rows:', manufacturedRows);
  console.log('    special rows:', specialRows);
  console.log('  NOT in ProductMaster:', notInProductMaster);
  if (unmatchedItemCodes.size) {
    const top = Array.from(unmatchedItemCodes.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20);
    console.log('  unmatched itemCodes (top):');
    for (const [code, n] of top) console.log('   -', code, 'x', n);
  }

  console.log('');
  console.log('Case-insensitive match (uppercased):');
  console.log('  matched to ProductMaster:', pmMatchedRowsCaseInsensitive);
  console.log('    manufactured rows:', manufacturedRowsCaseInsensitive);
  console.log('    special rows:', specialRowsCaseInsensitive);
  console.log('');
  console.log('Skipped rows:');
  console.log('  blank itemCode:', blankItemCode);
  console.log('  blank batchNumber:', blankBatchNumber);
}

main()
  .then(() => mongoose.disconnect())
  .catch((err) => {
    console.error(err);
    mongoose.disconnect().finally(() => process.exit(1));
  });

