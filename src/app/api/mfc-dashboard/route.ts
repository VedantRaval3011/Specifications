import { NextResponse } from 'next/server';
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

export interface MfcCapsuleItem {
  mfcNo: string;
  productCode: string;      // formula productCode (from masterFormulaDetails)
  pmProductCode: string;    // productmaster productCode (= batches itemCode)
  productName: string;
  specNo: string;
  batchCount: number;
  batchNumbers: string[];
  productMasterFound: boolean;
  effectiveBatchNo: string | null;
  effectiveBatchNoFound: boolean;
  mfcFileStatus: 'available' | 'missing' | 'near_expiry' | 'error';
  docxSpecFound: boolean;
  docxFileFound: boolean;
  reviewDate: string | null;
  daysUntilExpiry: number | null;
  therapeuticConditionFound: boolean;
  storageConditionFound: boolean;
  storageCondition: string | null;
  pmStorageDetails: { productCode: string; storageCondition: string | null; storageConditionFound: boolean }[];
}

export interface DashboardSection {
  totalMfcs: number;
  totalBatches: number;
  totalProductCodes: number;
  productMasterFound: number;
  productMasterMissing: number;
  effectiveBatchNoFound: number;
  effectiveBatchNoMissing: number;
  mfcFileAvailable: number;
  mfcFileError: number;
  mfcFileMissing: number;
  mfcFileNearExpiry: number;
  // SPEC classification is strictly product-code-wise
  // - found: valid expiry date, not expired, not near-expiry
  // - near_expiry: within next 30 days (inclusive)
  // - error: file present but unreadable/unparsed OR invalid/expired date
  // - missing: no spec file present
  docxSpecFound: number;
  docxSpecMissing: number;
  docxSpecError: number;
  docxSpecNearExpiry: number;
  // Document breakdown is computed ONLY from Available specs
  // (Found + Error + Near Expiry), excluding Missing specs.
  specDocxFound: number;
  specDocxMissing: number;
  specPdfFound: number;
  specPdfMissing: number;
  docxFileFound: number;
  docxFileMissing: number;
  therapeuticConditionFound: number;
  therapeuticConditionMissing: number;
  storageConditionFound: number;
  storageConditionMissing: number;
  therapeuticConditionDetails: { productCode: string; mfcNo: string | null; productName: string; batchCount: number; therapeuticCondition: string | null; therapeuticConditionFound: boolean }[];
  specDetails: { productCode: string; mfcNo: string | null; productName: string; batchCount: number; reviewDate: string | null; daysUntilExpiry: number | null; specStatus: 'found' | 'near_expiry' | 'error' | 'missing'; docxFound: boolean; pdfFound: boolean; errorReason: string | null }[];
  docxFileDetails: { productCode: string; mfcNo: string | null; productName: string; batchCount: number; docxStatus: 'available' | 'near_expiry' | 'error' | 'missing' }[];
  storageConditionDetails: { productCode: string; mfcNo: string | null; productName: string; batchCount: number; storageCondition: string | null; storageConditionFound: boolean }[];
  // Primary drill-down dataset. All filters/counts must be derived from this.
  productCodeDetails: {
    productCode: string;
    mfcNo: string | null;
    productName: string;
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
  }[];
  mfcs: MfcCapsuleItem[];
}

export async function GET() {
  try {
    await connectToDatabase();

    const filesDir = path.join(process.cwd(), 'files');
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // ── 1. Load all formulas ─────────────────────────────────────
    const formulas = await Formula.find({}).lean();

    // ── 2. Build ProductMaster lookups ────────────────────────────
    // PM has:
    //   - masterCardNo / masterCardNumber  (matches formula.masterFormulaDetails.masterCardNo)
    //   - productCode                      (matches batches[].itemCode)
    const productMasters = await ProductMaster.find({}).lean();

    // Index PM by masterCardNo (to join from formula)
    const pmByMasterCardNo = new Map<string, typeof productMasters[0][]>();
    // Index PM by productCode (for display / uniqueness)
    const pmByProductCode = new Map<string, typeof productMasters[0]>();

    for (const pm of productMasters) {
      // masterCardNo is the canonical field; masterCardNumber is what the XML import saves
      const mfcRef = (pm.masterCardNo as string | undefined) || (pm.masterCardNumber as string | undefined);
      if (mfcRef) {
        const key = mfcRef.toUpperCase();
        if (!pmByMasterCardNo.has(key)) pmByMasterCardNo.set(key, []);
        pmByMasterCardNo.get(key)!.push(pm);
      }
      if (pm.productCode) {
        pmByProductCode.set(pm.productCode as string, pm);
      }
    }

    // Build product-code sets directly from ProductMaster (DB logic)
    const pmSpecialCodes = new Set<string>();
    const pmEligibleCodes = new Set<string>();
    for (const pm of productMasters) {
      const code = ((pm.productCode as string) || '').trim();
      if (!code) continue;
      const name = ((pm.productName as string) || '').trim();
      if (SPECIAL_PATTERN.test(name)) pmSpecialCodes.add(code);
      else pmEligibleCodes.add(code);
    }

    // ── 3. Build batch lookup: itemCode → batch row count (+ batch numbers for MFC view) ─
    // Join: formula → PM via masterCardNo or masterCardNumber → PM.productCode = batch itemCode
    const allBatchDocs = await Batch.find(
      {},
      { 'batches.itemCode': 1, 'batches.batchNumber': 1 }
    ).lean();

    // DB logic: count batch rows (after trimming; ignore empty batchNumber).
    // Special is defined by ProductMaster productName; anything not identified as special counts as manufactured.
    let rawTotalBatches = 0;
    let manufacturedBatchRows = 0;
    let specialBatchRows = 0;
    const batchesByItemCode = new Map<string, string[]>();
    const itemCodesWithAnyBatch = new Set<string>();
    for (const doc of allBatchDocs) {
      for (const item of doc.batches) {
        const code = ((item.itemCode as string) || '').trim();
        if (!code) continue;

        const bn = ((item.batchNumber as string) || '').trim();
        if (!bn) continue;

        rawTotalBatches++;
        itemCodesWithAnyBatch.add(code);
        if (pmSpecialCodes.has(code)) specialBatchRows++;
        else manufacturedBatchRows++;

        if (!batchesByItemCode.has(code)) batchesByItemCode.set(code, []);
        batchesByItemCode.get(code)!.push(bn);
      }
    }

    // Product code counts must match ProductMaster totals (Compass):
    // - specialProductCodes = all PM special codes
    // - manufacturedProductCodes = eligible PM codes that have >=1 batch row
    // - nonManufacturedProductCodes = eligible PM codes with 0 batch rows
    const manufacturedProductCodes = new Set<string>();
    for (const code of pmEligibleCodes) {
      if (itemCodesWithAnyBatch.has(code)) manufacturedProductCodes.add(code);
    }

    // ── 4. Build DocxSpec lookup (by mfcNo) ───────────────────────
    const docxSpecs = await DocxSpec.find({}).lean();
    const docxByMfc = new Map<string, typeof docxSpecs[0]>();
    const docxByProdCode = new Map<string, typeof docxSpecs[0]>();
    for (const spec of docxSpecs) {
      if (spec.mfcNo) {
        docxByMfc.set((spec.mfcNo as string).toUpperCase(), spec);
      }
      if (spec.productCode) {
        docxByProdCode.set((spec.productCode as string).toUpperCase(), spec);
      }
    }

    // ── 5. List physical DOCX files ───────────────────────────────
    let allFiles: string[] = [];
    try {
      allFiles = fs.readdirSync(filesDir);
    } catch {
      allFiles = [];
    }
    const allFilesUpper = allFiles.map(f => ({ orig: f, up: path.basename(f, path.extname(f)).toUpperCase() }));

    // ── 6. Build per-MFC capsule data ─────────────────────────────
    const manufactured: MfcCapsuleItem[] = [];
    const nonManufactured: MfcCapsuleItem[] = [];
    const special: MfcCapsuleItem[] = [];

    // Gather ALL unique MFC keys from both Formulas and ProductMasters
    const allMfcKeys = new Set<string>();
    formulas.forEach(f => {
      const mfc = f.masterFormulaDetails?.masterCardNo as string;
      if (mfc) allMfcKeys.add(mfc.toUpperCase());
    });
    for (const key of pmByMasterCardNo.keys()) {
      allMfcKeys.add(key);
    }

    for (const mfcNoUpper of allMfcKeys) {
      // Find formula if it exists
      const formula = formulas.find(f => ((f.masterFormulaDetails?.masterCardNo as string) || '').toUpperCase() === mfcNoUpper);
      const det = formula?.masterFormulaDetails;

      const mfcNo = det?.masterCardNo ? (det.masterCardNo as string) : mfcNoUpper;
      const formulaProductCode = (det?.productCode as string) || '';
      
      // Get ALL PMs for this MFC — first try via masterCardNo/masterCardNumber index,
      // then fall back to a direct productCode match (handles cases where PM.masterCardNo = "N/A")
      let pms = pmByMasterCardNo.get(mfcNoUpper) || [];
      if (pms.length === 0 && formulaProductCode) {
        const pmByCode = pmByProductCode.get(formulaProductCode);
        if (pmByCode) pms = [pmByCode];
      }

      // Determine product name (fallback from formula to PM)
      const productName = det?.productName
        ? (det.productName as string)
        : (pms.length > 0 && pms[0].productName ? (pms[0].productName as string) : '');

      // PM productCodes (comma separated string for frontend)
      const pmProductCodesArray = pms.map(p => p.productCode as string).filter(Boolean);
      // Also include the formula's own productCode so batches are found even without a PM match
      if (formulaProductCode && !pmProductCodesArray.includes(formulaProductCode)) {
        pmProductCodesArray.push(formulaProductCode);
      }
      const pmProductCode = pmProductCodesArray.join(', ');

      // ── Batch lookup via ALL PM productCodes (+ formula productCode fallback) ──
      // Keep row-based counting per product code; do not dedupe across codes.
      const batchNumbers: string[] = [];
      for (const code of pmProductCodesArray) {
        const bnList = batchesByItemCode.get(code);
        if (!bnList) continue;
        batchNumbers.push(...bnList);
      }
      const batchCount = batchNumbers.length;

      // ── DocxSpec lookup via mfcNo or formula productCode ───────
      const spec =
        docxByMfc.get(mfcNoUpper) ||
        (formulaProductCode ? docxByProdCode.get(formulaProductCode.toUpperCase()) : undefined) ||
        undefined;
      const reviewDate = (spec?.reviewDate as string) || null;
      const parsedReview = parseReviewDate(reviewDate || undefined);
      let daysUntilExpiry: number | null = null;
      if (parsedReview) {
        daysUntilExpiry = Math.floor(
          (parsedReview.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
        );
      }

      // ── Physical file status ────────────────────────────────────
      const fileMatch = allFilesUpper.find(
        (f) => f.up.includes(mfcNoUpper) || (pmProductCode && f.up.includes(pmProductCode.toUpperCase()))
      );
      let mfcFileStatus: MfcCapsuleItem['mfcFileStatus'] = 'missing';
      if (fileMatch) {
        const ext = path.extname(fileMatch.orig).toLowerCase();
        if (ext === '.docx' || ext === '.doc') {
          mfcFileStatus =
            daysUntilExpiry !== null &&
            daysUntilExpiry >= 0 &&
            daysUntilExpiry <= NEAR_EXPIRY_DAYS
              ? 'near_expiry'
              : 'available';
        } else {
          mfcFileStatus = 'error';
        }
      }

      // Effective batch no comes from PM (take first valid one)
      let effectiveBatchNo: string | null = null;
      for (const p of pms) {
        const bn = p.effectiveBatchNo ? (p.effectiveBatchNo as string).trim() : null;
        if (bn) {
          effectiveBatchNo = bn;
          break;
        }
      }
      const effectiveBatchNoFound = !!effectiveBatchNo;

      // PM capsule logic (as requested):
      // - Green: formula productCode exists in ProductMaster
      // - Red: formula productCode exists in Formula but NOT in ProductMaster
      const formulaCodeTrimmed = (formulaProductCode || '').trim();
      const productCodeInProductMaster = !!(formulaCodeTrimmed && pmByProductCode.has(formulaCodeTrimmed));

      // Therapeutic / Storage condition per-MFC: use the PM record for this product code
      const pmForCode = pmByProductCode.get(formulaCodeTrimmed);
      const therapeuticConditionFound = pmForCode ? isValidField(pmForCode.therapeuticCategory) : false;
      const storageConditionFound = pmForCode ? isValidField(pmForCode.storageCondition) : false;

      const capsule: MfcCapsuleItem = {
        mfcNo,
        productCode: formulaProductCode,
        pmProductCode,
        productName,
        specNo: (det?.specification as string) || '',
        batchCount,
        batchNumbers,
        productMasterFound: productCodeInProductMaster,
        effectiveBatchNo: effectiveBatchNoFound ? effectiveBatchNo : null,
        effectiveBatchNoFound,
        mfcFileStatus,
        docxSpecFound: !!spec,
        docxFileFound: mfcFileStatus === 'available' || mfcFileStatus === 'near_expiry',
        reviewDate,
        daysUntilExpiry,
        therapeuticConditionFound,
        storageConditionFound,
        storageCondition: pmForCode?.storageCondition ? String(pmForCode.storageCondition).trim() || null : null,
        pmStorageDetails: pms.map(p => {
          const sc = p.storageCondition ? String(p.storageCondition).trim() : null;
          return {
            productCode: String(p.productCode || ''),
            storageCondition: sc || null,
            storageConditionFound: isValidField(p.storageCondition),
          };
        }),
      };

      if (SPECIAL_PATTERN.test(productName)) {
        special.push(capsule);
      } else if (batchCount > 0) {
        manufactured.push(capsule);
      } else {
        nonManufactured.push(capsule);
      }
    }

    // ── 7. Summarize each section ────────────────────────────────
    const summarize = (
      list: MfcCapsuleItem[],
      totalBatchesOverride?: number,
      // When provided, this set is BOTH the totalProductCodes value and the
      // universe iterated to compute all label counts (PM/Batch/Spec/Docx).
      // This ensures Found + Missing === totalProductCodes for every capsule.
      productCodeUniverse?: Set<string>
    ): DashboardSection => {
      const totalBatches =
        typeof totalBatchesOverride === 'number'
          ? totalBatchesOverride
          : list.reduce((s, m) => s + m.batchCount, 0);

      // Resolve the universe of product codes for this section.
      // If a universe was explicitly supplied, use it directly so that all
      // label counts are computed against the same denominator shown in the UI.
      const codesUniverse: Set<string> = productCodeUniverse ?? (() => {
        const s = new Set<string>();
        for (const m of list) {
          const code = (m.productCode || '').trim();
          if (code) s.add(code);
        }
        return s;
      })();

      const totalProductCodes = codesUniverse.size;

      // PM (ProductMaster) presence by productCode
      const pmFoundCodes = new Set<string>();
      const pmMissingCodes = new Set<string>();

      // Batch (effectiveBatchNo) presence by productCode (from ProductMaster)
      const effBatchFoundCodes = new Set<string>();
      const effBatchMissingCodes = new Set<string>();

      // Spec (DocxSpecs) presence by productCode
      const specFoundCodes = new Set<string>();
      const specMissingCodes = new Set<string>();
      const specErrorCodes = new Set<string>();
      const specNearExpiryCodes = new Set<string>();

      // From available Spec data (Found+Error+Near Expiry only): physical docx/pdf file presence
      const specDocxFoundCodes = new Set<string>();
      const specDocxMissingCodes = new Set<string>();
      const specPdfFoundCodes = new Set<string>();
      const specPdfMissingCodes = new Set<string>();

      // DOCX physical file presence by productCode
      const docxFileFoundCodes = new Set<string>();
      const docxFileMissingCodes = new Set<string>();
      const docxNearExpiryCodes = new Set<string>();
      const docxErrorCodes = new Set<string>();

      // Therapeutic / Storage condition presence by productCode
      const therapFoundCodes = new Set<string>();
      const therapMissingCodes = new Set<string>();
      const storageFoundCodes = new Set<string>();
      const storageMissingCodes = new Set<string>();

      const productCodeDetails: DashboardSection['productCodeDetails'] = [];

      for (const code of codesUniverse) {
        const pm = pmByProductCode.get(code);
        if (pm) {
          pmFoundCodes.add(code);
          const ebn = pm.effectiveBatchNo ? String(pm.effectiveBatchNo).trim() : '';
          if (ebn) effBatchFoundCodes.add(code);
          else effBatchMissingCodes.add(code);

          if (isValidField(pm.therapeuticCategory)) therapFoundCodes.add(code);
          else therapMissingCodes.add(code);

          if (isValidField(pm.storageCondition)) storageFoundCodes.add(code);
          else storageMissingCodes.add(code);
        } else {
          pmMissingCodes.add(code);
          effBatchMissingCodes.add(code);
          therapMissingCodes.add(code);
          storageMissingCodes.add(code);
        }

        // Spec found by productCode (case-insensitive)
        const up = code.toUpperCase();
        const spec = docxByProdCode.get(up);

        // Physical spec documents by productCode (DOCX / PDF)
        const hasDocx = allFilesUpper.some(f => {
          if (!f.up.includes(up)) return false;
          const ext = path.extname(f.orig).toLowerCase();
          return ext === '.docx' || ext === '.doc';
        });
        const hasPdf = allFilesUpper.some(f => {
          if (!f.up.includes(up)) return false;
          const ext = path.extname(f.orig).toLowerCase();
          return ext === '.pdf';
        });

        let specStatus: 'found' | 'near_expiry' | 'error' | 'missing' = 'missing';
        let reviewDate: string | null = null;
        let daysUntilExpiry: number | null = null;
        let specErrorReason: string | null = null;

        if (!spec) {
          // If the file exists but couldn't be parsed/imported, treat as Error (corrupted/unreadable).
          // If no file exists at all, treat as Missing.
          if (hasDocx || hasPdf) {
            specStatus = 'error';
            specErrorCodes.add(code);
            specErrorReason = 'Spec file found (DOCX/PDF) but could not be parsed/imported (corrupted/unreadable/unprocessed).';
          } else {
            specStatus = 'missing';
            specMissingCodes.add(code);
          }
        } else {
          reviewDate = (spec?.reviewDate as string) || null;
          const parsedReview = parseReviewDate(reviewDate || undefined);
          if (parsedReview) {
            daysUntilExpiry = Math.floor(
              (parsedReview.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
            );
          }

          // Spec status:
          // - error: invalid/unparseable date OR expired (days < 0)
          // - near_expiry: within next 30 days (0..30)
          // - found: valid and > 30 days remaining
          if (daysUntilExpiry === null || daysUntilExpiry < 0) {
            specStatus = 'error';
            specErrorCodes.add(code);
            if (daysUntilExpiry === null) {
              specErrorReason = 'Invalid or missing review/expiry date in the SPEC metadata.';
            } else {
              specErrorReason = `Expired (review/expiry date passed ${Math.abs(daysUntilExpiry)} day(s) ago).`;
            }
          } else if (daysUntilExpiry <= NEAR_EXPIRY_DAYS) {
            specStatus = 'near_expiry';
            specNearExpiryCodes.add(code);
          } else {
            specStatus = 'found';
            specFoundCodes.add(code);
          }
        }

        // Document breakdown must exclude spec-missing product codes entirely.
        if (specStatus !== 'missing') {
          if (hasDocx) specDocxFoundCodes.add(code);
          else specDocxMissingCodes.add(code);
          if (hasPdf) specPdfFoundCodes.add(code);
          else specPdfMissingCodes.add(code);
        }

        // Keep a single per-product-code detail row used by the UI drill-down.
        const mfcItem = list.find(m => (m.pmStorageDetails || []).some(d => d.productCode === code));
        productCodeDetails.push({
          productCode: code,
          mfcNo: mfcItem?.mfcNo ?? null,
          productName: pm?.productName ? String(pm.productName) : (mfcItem?.productName ?? ''),
          batchCount: (batchesByItemCode.get(code) ?? []).length,
          productMasterFound: !!pm,
          effectiveBatchNo: pm?.effectiveBatchNo ? String(pm.effectiveBatchNo).trim() || null : null,
          effectiveBatchNoFound: !!(pm?.effectiveBatchNo && String(pm.effectiveBatchNo).trim()),
          specStatus,
          reviewDate,
          daysUntilExpiry,
          specDocxFound: hasDocx,
          specPdfFound: hasPdf,
          specErrorReason: specStatus === 'error' ? (specErrorReason || 'Unknown error') : null,
        });

        // Physical file match by productCode (case-insensitive "includes" like before)
        const fileMatch = allFilesUpper.find((f) => f.up.includes(up));
        if (!fileMatch) {
          docxFileMissingCodes.add(code);
          continue;
        }
        const ext = path.extname(fileMatch.orig).toLowerCase();
        if (ext !== '.docx' && ext !== '.doc') {
          docxErrorCodes.add(code);
          continue;
        }

        // Near-expiry derived from spec.reviewDate when available; else treat as available.
        const reviewDateForDocx = (spec?.reviewDate as string) || null;
        const parsedReviewForDocx = parseReviewDate(reviewDateForDocx || undefined);
        let daysUntilExpiryForDocx: number | null = null;
        if (parsedReviewForDocx) {
          daysUntilExpiryForDocx = Math.floor(
            (parsedReviewForDocx.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
          );
        }
        if (
          daysUntilExpiryForDocx !== null &&
          daysUntilExpiryForDocx >= 0 &&
          daysUntilExpiryForDocx <= NEAR_EXPIRY_DAYS
        ) {
          docxNearExpiryCodes.add(code);
        } else {
          docxFileFoundCodes.add(code);
        }
      }

      return {
        totalMfcs: list.length,
        totalBatches,
        totalProductCodes,
        productMasterFound: pmFoundCodes.size,
        productMasterMissing: pmMissingCodes.size,
        effectiveBatchNoFound: effBatchFoundCodes.size,
        effectiveBatchNoMissing: effBatchMissingCodes.size,
        mfcFileAvailable: docxFileFoundCodes.size,
        mfcFileError: docxErrorCodes.size,
        mfcFileMissing: docxFileMissingCodes.size,
        mfcFileNearExpiry: docxNearExpiryCodes.size,
        docxSpecFound: specFoundCodes.size,
        docxSpecMissing: specMissingCodes.size,
        docxSpecError: specErrorCodes.size,
        docxSpecNearExpiry: specNearExpiryCodes.size,
        specDocxFound: specDocxFoundCodes.size,
        specDocxMissing: specDocxMissingCodes.size,
        specPdfFound: specPdfFoundCodes.size,
        specPdfMissing: specPdfMissingCodes.size,
        docxFileFound: docxFileFoundCodes.size + docxNearExpiryCodes.size,
        docxFileMissing: docxFileMissingCodes.size + docxErrorCodes.size,
        therapeuticConditionFound: therapFoundCodes.size,
        therapeuticConditionMissing: therapMissingCodes.size,
        storageConditionFound: storageFoundCodes.size,
        storageConditionMissing: storageMissingCodes.size,
        therapeuticConditionDetails: [...therapFoundCodes, ...therapMissingCodes].map(code => {
          const pm = pmByProductCode.get(code);
          const tc = pm?.therapeuticCategory ? String(pm.therapeuticCategory).trim() : null;
          const mfcItem = list.find(m => (m.pmStorageDetails || []).some(d => d.productCode === code));
          return {
            productCode: code,
            mfcNo: mfcItem?.mfcNo ?? null,
            productName: pm?.productName ? String(pm.productName) : (mfcItem?.productName ?? ''),
            batchCount: (batchesByItemCode.get(code) ?? []).length,
            therapeuticCondition: tc || null,
            therapeuticConditionFound: therapFoundCodes.has(code),
          };
        }),
        // Derive spec details from the same per-product-code dataset used for counting
        // to guarantee 100% consistency between summary and drill-down.
        specDetails: productCodeDetails.map((r) => ({
          productCode: r.productCode,
          mfcNo: r.mfcNo,
          productName: r.productName,
          batchCount: r.batchCount,
          reviewDate: r.reviewDate,
          daysUntilExpiry: r.daysUntilExpiry,
          specStatus: r.specStatus,
          // IMPORTANT: docx/pdf breakdown must exclude spec-missing rows,
          // but the row itself still carries the booleans for UI rendering.
          docxFound: r.specStatus !== 'missing' ? r.specDocxFound : false,
          pdfFound: r.specStatus !== 'missing' ? r.specPdfFound : false,
          errorReason: r.specErrorReason,
        })),
        docxFileDetails: [...docxFileFoundCodes, ...docxNearExpiryCodes, ...docxErrorCodes, ...docxFileMissingCodes].map(code => {
          const pm = pmByProductCode.get(code);
          const mfcItem = list.find(m => (m.pmStorageDetails || []).some(d => d.productCode === code));
          const docxStatus: 'available' | 'near_expiry' | 'error' | 'missing' =
            docxNearExpiryCodes.has(code) ? 'near_expiry'
              : docxFileFoundCodes.has(code) ? 'available'
                : docxErrorCodes.has(code) ? 'error'
                  : 'missing';
          return {
            productCode: code,
            mfcNo: mfcItem?.mfcNo ?? null,
            productName: pm?.productName ? String(pm.productName) : (mfcItem?.productName ?? ''),
            batchCount: (batchesByItemCode.get(code) ?? []).length,
            docxStatus,
          };
        }),
        storageConditionDetails: [...storageFoundCodes, ...storageMissingCodes].map(code => {
          const pm = pmByProductCode.get(code);
          const sc = pm?.storageCondition ? String(pm.storageCondition).trim() : null;
          const mfcItem = list.find(m => (m.pmStorageDetails || []).some(d => d.productCode === code));
          return {
            productCode: code,
            mfcNo: mfcItem?.mfcNo ?? null,
            productName: pm?.productName ? String(pm.productName) : (mfcItem?.productName ?? ''),
            batchCount: (batchesByItemCode.get(code) ?? []).length,
            storageCondition: sc || null,
            storageConditionFound: storageFoundCodes.has(code),
          };
        }),
        productCodeDetails,
        mfcs: list,
      };
    };

    // Build explicit product-code universes so every label capsule uses the
    // same denominator as totalProductCodes — guaranteeing Found + Missing = total.
    const nonManufacturedProductCodes = new Set<string>();
    for (const code of pmEligibleCodes) {
      if (!itemCodesWithAnyBatch.has(code)) nonManufacturedProductCodes.add(code);
    }

    const manufacturedSummary = summarize(manufactured, manufacturedBatchRows, manufacturedProductCodes);
    const nonManufacturedSummary = summarize(nonManufactured, 0, nonManufacturedProductCodes);
    const specialSummary = summarize(special, specialBatchRows, pmSpecialCodes);

    // ── 8. Batch Reconciliation totals ───────────────────────────
    // rawTotalBatches = ground truth from DB (every batch entry)
    // Groups are mutually exclusive splits of the manufactured + special sets.
    // nonManufactured contributes 0 batches but its MFC count goes to noBatchMfcs.
    const mfc3PlusList = manufactured.filter((m) => m.batchCount >= 3);
    const mfc1to2List  = manufactured.filter((m) => m.batchCount >= 1 && m.batchCount < 3);
    const noBatchList  = nonManufactured; // batchCount === 0 by definition

    const mfc3PlusBatches = mfc3PlusList.reduce((s, m) => s + m.batchCount, 0);
    const mfc1to2Batches  = mfc1to2List.reduce((s, m) => s + m.batchCount, 0);
    const specialBatches  = special.reduce((s, m) => s + m.batchCount, 0);

    const reconciliation = {
      totalBatches: rawTotalBatches,           // ground truth: every batch in DB
      mfc3PlusBatches,
      mfc3PlusMfcs: mfc3PlusList.length,
      mfc1to2Batches,
      mfc1to2Mfcs: mfc1to2List.length,
      noBatchBatches: 0,
      noBatchMfcs: noBatchList.length,
      specialBatches,
      specialMfcs: special.length,
      // sum = mfc3PlusBatches + mfc1to2Batches + specialBatches (used to detect unattributed)
      attributedBatches: mfc3PlusBatches + mfc1to2Batches + specialBatches,
    };

    return NextResponse.json({
      success: true,
      manufactured: manufacturedSummary,
      nonManufactured: nonManufacturedSummary,
      special: specialSummary,
      reconciliation,
    });
  } catch (err) {
    console.error('mfc-dashboard error:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
