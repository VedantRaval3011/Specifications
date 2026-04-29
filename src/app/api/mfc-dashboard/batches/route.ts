import { NextRequest, NextResponse } from 'next/server';
import connectToDatabase from '@/lib/db';
import Batch from '@/models/Batch';
import { DocxSpec } from '@/models/DocxSpec';
import * as fs from 'fs';
import * as path from 'path';

const NEAR_EXPIRY_DAYS = 30;

function parseReviewDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const match = dateStr.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
  if (match) {
    return new Date(parseInt(match[3]), parseInt(match[2]) - 1, parseInt(match[1]));
  }
  const parsed = new Date(dateStr);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export interface BatchDetail {
  batchNumber: string;
  productCode: string;
  specStatus: 'found' | 'near_expiry' | 'error' | 'missing';
  specDocxFound: boolean;
  specPdfFound: boolean;
  reviewDate: string | null;
  daysUntilExpiry: number | null;
  specErrorReason: string | null;
}

// GET /api/mfc-dashboard/batches?productCode=PC001
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const productCode = searchParams.get('productCode');

    if (!productCode) {
      return NextResponse.json({ success: false, error: 'productCode is required' }, { status: 400 });
    }

    await connectToDatabase();

    const filesDir = path.join(process.cwd(), 'files');
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let allFiles: string[] = [];
    try { allFiles = fs.readdirSync(filesDir); } catch { allFiles = []; }
    const up = productCode.toUpperCase();
    const allFilesUpper = allFiles.map(f => ({ orig: f, up: path.basename(f, path.extname(f)).toUpperCase() }));

    // Fetch batch numbers for this product code
    const batchDocs = await Batch.find(
      { 'batches.itemCode': productCode },
      { 'batches.itemCode': 1, 'batches.batchNumber': 1 }
    ).lean();

    const batchNumbers: string[] = [];
    for (const doc of batchDocs) {
      for (const item of doc.batches) {
        const code = ((item.itemCode as string) || '').trim();
        const bn = ((item.batchNumber as string) || '').trim();
        if (code === productCode && bn) batchNumbers.push(bn);
      }
    }

    // Look up spec for this product code
    const spec = await DocxSpec.findOne({ productCode: { $regex: new RegExp(`^${up}$`, 'i') } }).lean();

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

    let specStatus: BatchDetail['specStatus'] = 'missing';
    let specErrorReason: string | null = null;

    if (!spec) {
      if (hasDocx || hasPdf) {
        specStatus = 'error';
        specErrorReason = 'Spec file found but could not be parsed/imported.';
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

    const batches: BatchDetail[] = batchNumbers.map(bn => ({
      batchNumber: bn,
      productCode,
      specStatus,
      specDocxFound: specStatus !== 'missing' ? hasDocx : false,
      specPdfFound: specStatus !== 'missing' ? hasPdf : false,
      reviewDate,
      daysUntilExpiry,
      specErrorReason: specStatus === 'error' ? specErrorReason : null,
    }));

    return NextResponse.json({ success: true, productCode, batches });
  } catch (err) {
    console.error('mfc-dashboard/batches error:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
