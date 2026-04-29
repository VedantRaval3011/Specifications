const { MongoClient } = require('mongodb');
const SPECIAL = /placebo|media\s*fill|mediafill/i;

async function main() {
  const client = new MongoClient('mongodb://127.0.0.1:27017');
  await client.connect();
  const db = client.db('formula-master');

  // ── Raw counts ──────────────────────────────────────────────
  const batchDocs = await db.collection('batches').find({}).toArray();
  const batchByItemCode = new Map();
  let totalBatches = 0;
  for (const doc of batchDocs) {
    for (const b of (doc.batches || [])) {
      const code = (b.itemCode || '').trim();
      if (!code) continue;
      totalBatches++;
      batchByItemCode.set(code, (batchByItemCode.get(code) || 0) + 1);
    }
  }

  const pms = await db.collection('productmasters').find({}).toArray();
  const pmByCode = new Map();
  const pmByMfc  = new Map();
  for (const pm of pms) {
    const code = (pm.productCode || '').trim();
    const mfc  = (pm.masterCardNo || pm.masterCardNumber || '').trim().toUpperCase();
    if (code) pmByCode.set(code, pm);
    if (mfc && mfc !== 'N/A') {
      if (!pmByMfc.has(mfc)) pmByMfc.set(mfc, []);
      pmByMfc.get(mfc).push(pm);
    }
  }

  const formulas = await db.collection('formulas').find({}).toArray();

  const specs = await db.collection('docxspecs').find({}).toArray();
  const specByMfc  = new Map();
  const specByCode = new Map();
  for (const s of specs) {
    const mfc  = (s.mfcNo      || '').trim().toUpperCase();
    const code = (s.productCode || '').trim().toUpperCase();
    if (mfc)  specByMfc.set(mfc, s);
    if (code) specByCode.set(code, s);
  }

  // ── Build allMfcKeys exactly as mfc-dashboard API ───────────
  const allMfcKeys = new Set();
  formulas.forEach(f => {
    const mfc = (f.masterFormulaDetails?.masterCardNo || '').trim().toUpperCase();
    if (mfc) allMfcKeys.add(mfc);
  });
  for (const key of pmByMfc.keys()) allMfcKeys.add(key);

  console.log('Total unique MFC keys:', allMfcKeys.size);
  console.log('Total raw batches:', totalBatches);

  // ── Build capsules ───────────────────────────────────────────
  const manufactured    = [];
  const nonManufactured = [];
  const specialArr      = [];

  for (const mfcNoUpper of allMfcKeys) {
    const formula      = formulas.find(f => (f.masterFormulaDetails?.masterCardNo || '').toUpperCase() === mfcNoUpper);
    const det          = formula?.masterFormulaDetails;
    const formulaCode  = (det?.productCode || '').trim();
    const productName  = (det?.productName || '').trim();

    let pmsForMfc = pmByMfc.get(mfcNoUpper) || [];
    if (pmsForMfc.length === 0 && formulaCode) {
      const pm = pmByCode.get(formulaCode);
      if (pm) pmsForMfc = [pm];
    }

    const allCodes = [...new Set([
      ...pmsForMfc.map(p => (p.productCode || '').trim()),
      formulaCode
    ].filter(Boolean))];

    let batchCount = 0;
    for (const c of allCodes) batchCount += batchByItemCode.get(c) || 0;

    const pmProductCodesArr = [...new Set(pmsForMfc.map(p => (p.productCode || '').trim()).filter(Boolean))];

    let effectiveBatchNo = null;
    for (const p of pmsForMfc) {
      const bn = (p.effectiveBatchNo || '').trim();
      if (bn && bn !== '0' && bn !== '') { effectiveBatchNo = bn; break; }
    }

    const nameForSpecial = productName || (pmsForMfc[0]?.productName || '');
    const spec = specByMfc.get(mfcNoUpper) ||
      (formulaCode ? specByCode.get(formulaCode.toUpperCase()) : undefined);

    const capsule = {
      mfcNo: mfcNoUpper,
      productCode: formulaCode,
      pmProductCode: pmProductCodesArr.join(', '),
      productName: nameForSpecial,
      batchCount,
      productMasterFound: pmsForMfc.length > 0,
      effectiveBatchNoFound: !!effectiveBatchNo,
      docxSpecFound: !!spec,
    };

    if (SPECIAL.test(nameForSpecial))  specialArr.push(capsule);
    else if (batchCount > 0)           manufactured.push(capsule);
    else                               nonManufactured.push(capsule);
  }

  // ── Summarize ────────────────────────────────────────────────
  function summarize(list, label) {
    const totalB  = list.reduce((s, m) => s + m.batchCount, 0);
    const allCodes = new Set(list.flatMap(m => m.pmProductCode.split(', ').filter(Boolean)));
    console.log('\n=== ' + label + ' ===');
    console.log('MFCs:            ', list.length);
    console.log('Total Batches:   ', totalB);
    console.log('Product Codes:   ', allCodes.size);
    console.log('PM found:        ', list.filter(m => m.productMasterFound).length);
    console.log('PM missing:      ', list.filter(m => !m.productMasterFound).length);
    console.log('EffBatch found:  ', list.filter(m => m.effectiveBatchNoFound).length);
    console.log('EffBatch missing:', list.filter(m => !m.effectiveBatchNoFound).length);
    console.log('Spec found:      ', list.filter(m => m.docxSpecFound).length);
    console.log('Spec missing:    ', list.filter(m => !m.docxSpecFound).length);
    return { list, totalB };
  }

  const { list: mfgList, totalB: mfgB }    = summarize(manufactured,    'MANUFACTURED (batchCount>0, non-special)');
  const { list: nonList, totalB: nonB }     = summarize(nonManufactured, 'NON-MANUFACTURED (batchCount=0, non-special)');
  const { list: spcList, totalB: spcB }     = summarize(specialArr,      'SPECIAL (placebo/mediafill)');

  // ── Batch Reconciliation ─────────────────────────────────────
  const allMfcsList = [...mfgList, ...nonList, ...spcList];
  const mfc3plus = allMfcsList.filter(m => !SPECIAL.test(m.productName) && m.batchCount >= 3);
  const mfc1to2  = allMfcsList.filter(m => !SPECIAL.test(m.productName) && m.batchCount >= 1 && m.batchCount < 3);
  const noBatch  = allMfcsList.filter(m => !SPECIAL.test(m.productName) && m.batchCount === 0);
  const spc      = allMfcsList.filter(m => SPECIAL.test(m.productName));

  console.log('\n=== BATCH RECONCILIATION (reference: 4384 = 4218+127+0+39) ===');
  console.log('Total batches sum:', mfgB + nonB + spcB);
  console.log('MFC 3+ batches:  ', mfc3plus.reduce((s,m)=>s+m.batchCount,0), '(', mfc3plus.length, 'MFCs)  [ref: 4218, 335 MFCs]');
  console.log('MFC 1-2 batches: ', mfc1to2.reduce((s,m)=>s+m.batchCount,0),  '(', mfc1to2.length,  'MFCs)  [ref: 127,  100 MFCs]');
  console.log('No batch:        ', 0, '(', noBatch.length, 'MFCs)  [ref: 0,    479 MFCs]');
  console.log('Special:         ', spc.reduce((s,m)=>s+m.batchCount,0),  '(', spc.length,  'MFCs)  [ref: 39,   26  MFCs]');

  await client.close();
}
main().catch(console.error);
