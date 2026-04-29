import { NextRequest, NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import { Formula } from '@/models/Formula';
import ProductMaster from '@/models/ProductMaster';
import Batch from '@/models/Batch';
import { DocxSpec } from '@/models/DocxSpec';
import * as fs from 'fs';
import * as path from 'path';

const SPECIAL_PATTERN = /placebo|media\s*fill|mediafill/i;
const NEAR_EXPIRY_DAYS = 30;
const INVALID_VALUES = /^(n\/a|-|\.)$/i;

function isValidField(value: unknown): boolean {
  const s = String(value ?? '').trim();
  return s.length > 0 && !INVALID_VALUES.test(s);
}

function parseReviewDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const match = dateStr.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
  if (match) {
    return new Date(parseInt(match[3]), parseInt(match[2]) - 1, parseInt(match[1]));
  }
  const parsed = new Date(dateStr);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export interface ProductCodeDetail {
  productCode: string;
  productName: string;
  mfcNo: string | null;
  batchCount: number;
  productMasterFound: boolean;
  effectiveBatchNo: string | null;
  effectiveBatchNoFound: boolean;
  specStatus: 'found' | 'near_expiry' | 'error' | 'missing';
  reviewDate: string | null;
  daysUntilExpiry: number | null;
  specDocxFound: boolean;
  specPdfFound: boolean;
  specErrorReason: string | null;
  therapeuticConditionFound: boolean;
  storageConditionFound: boolean;
  storageCondition: string | null;
}

// GET /api/mfc-dashboard/products?mfcNo=MFC001&section=manufactured
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const mfcNo = searchParams.get('mfcNo');
    const section = searchParams.get('section') as 'manufactured' | 'nonManufactured' | 'special' | null;

    if (!mfcNo) {
      return NextResponse.json({ success: false, error: 'mfcNo is required' }, { status: 400 });
    }

    await connectToDatabase();

    const filesDir = path.join(process.cwd(), 'files');
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let allFiles: string[] = [];
    try { allFiles = fs.readdirSync(filesDir); } catch { allFiles = []; }
    const allFilesUpper = allFiles.map(f => ({ orig: f, up: path.basename(f, path.extname(f)).toUpperCase() }));

    const mfcNoUpper = mfcNo.toUpperCase();

    // Find formula for this MFC
    const formula = await Formula.findOne({
      'masterFormulaDetails.masterCardNo': { $regex: new RegExp(`^${mfcNoUpper}$`, 'i') }
    }).lean();

    const formulaProductCode = (formula?.masterFormulaDetails?.productCode as string) || '';

    // Get all PMs linked to this MFC
    const pms = await ProductMaster.find({
      $or: [
        { masterCardNo: { $regex: new RegExp(`^${mfcNoUpper}$`, 'i') } },
        { masterCardNumber: { $regex: new RegExp(`^${mfcNoUpper}$`, 'i') } },
        ...(formulaProductCode ? [{ productCode: formulaProductCode }] : []),
      ]
    }).lean();

    // Collect all product codes for this MFC
    const productCodes = new Set<string>();
    for (const pm of pms) {
      if (pm.productCode) productCodes.add(pm.productCode as string);
    }
    if (formulaProductCode) productCodes.add(formulaProductCode);

    // Build batch lookup
    const allBatchDocs = await Batch.find(
      { 'batches.itemCode': { $in: Array.from(productCodes) } },
      { 'batches.itemCode': 1, 'batches.batchNumber': 1 }
    ).lean();

    const batchesByItemCode = new Map<string, string[]>();
    for (const doc of allBatchDocs) {
      for (const item of doc.batches) {
        const code = ((item.itemCode as string) || '').trim();
        const bn = ((item.batchNumber as string) || '').trim();
        if (!code || !bn) continue;
        if (!batchesByItemCode.has(code)) batchesByItemCode.set(code, []);
        batchesByItemCode.get(code)!.push(bn);
      }
    }

    // Build DocxSpec lookup
    const docxSpecs = await DocxSpec.find({
      $or: [
        { mfcNo: { $regex: new RegExp(`^${mfcNoUpper}$`, 'i') } },
        ...(productCodes.size > 0 ? [{ productCode: { $in: Array.from(productCodes) } }] : []),
      ]
    }).lean();

    const docxByProdCode = new Map<string, typeof docxSpecs[0]>();
    for (const spec of docxSpecs) {
      if (spec.productCode) docxByProdCode.set((spec.productCode as string).toUpperCase(), spec);
    }
    // fallback: if spec is only indexed by mfcNo
    const mfcSpec = docxSpecs.find(s => s.mfcNo && (s.mfcNo as string).toUpperCase() === mfcNoUpper);

    const pmByProductCode = new Map<string, typeof pms[0]>();
    for (const pm of pms) {
      if (pm.productCode) pmByProductCode.set(pm.productCode as string, pm);
    }

    const results: ProductCodeDetail[] = [];

    for (const code of productCodes) {
      const pm = pmByProductCode.get(code);
      const up = code.toUpperCase();
      const spec = docxByProdCode.get(up) || mfcSpec;

      const batchNumbers = batchesByItemCode.get(code) ?? [];
      const batchCount = batchNumbers.length;

      // Spec status
      const reviewDate = (spec?.reviewDate as string) || null;
      const parsedReview = parseReviewDate(reviewDate || undefined);
      let daysUntilExpiry: number | null = null;
      if (parsedReview) {
        daysUntilExpiry = Math.floor((parsedReview.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      }

      const hasDocx = allFilesUpper.some(f => {
        if (!f.up.includes(up)) return false;
        const ext = path.extname(f.orig).toLowerCase();
        return ext === '.docx' || ext === '.doc';
      });
      const hasPdf = allFilesUpper.some(f => {
        if (!f.up.includes(up)) return false;
        return path.extname(f.orig).toLowerCase() === '.pdf';
      });

      let specStatus: ProductCodeDetail['specStatus'] = 'missing';
      let specErrorReason: string | null = null;

      if (!spec) {
        if (hasDocx || hasPdf) {
          specStatus = 'error';
          specErrorReason = 'Spec file found but could not be parsed/imported.';
        } else {
          specStatus = 'missing';
        }
      } else if (daysUntilExpiry === null || daysUntilExpiry < 0) {
        specStatus = 'error';
        specErrorReason = daysUntilExpiry === null
          ? 'Invalid or missing review/expiry date.'
          : `Expired ${Math.abs(daysUntilExpiry)} day(s) ago.`;
      } else if (daysUntilExpiry <= NEAR_EXPIRY_DAYS) {
        specStatus = 'near_expiry';
      } else {
        specStatus = 'found';
      }

      const effectiveBatchNo = pm?.effectiveBatchNo ? String(pm.effectiveBatchNo).trim() || null : null;

      results.push({
        productCode: code,
        productName: pm?.productName ? String(pm.productName) : (formula?.masterFormulaDetails?.productName as string || ''),
        mfcNo: mfcNo,
        batchCount,
        productMasterFound: !!pm,
        effectiveBatchNo,
        effectiveBatchNoFound: !!effectiveBatchNo,
        specStatus,
        reviewDate,
        daysUntilExpiry,
        specDocxFound: specStatus !== 'missing' ? hasDocx : false,
        specPdfFound: specStatus !== 'missing' ? hasPdf : false,
        specErrorReason: specStatus === 'error' ? specErrorReason : null,
        therapeuticConditionFound: pm ? isValidField(pm.therapeuticCategory) : false,
        storageConditionFound: pm ? isValidField(pm.storageCondition) : false,
        storageCondition: pm?.storageCondition ? String(pm.storageCondition).trim() || null : null,
      });
    }

    // Sort by batch count desc
    results.sort((a, b) => b.batchCount - a.batchCount);

    return NextResponse.json({ success: true, mfcNo, products: results });
  } catch (err) {
    console.error('mfc-dashboard/products error:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
