import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { Formula } from '@/models/Formula';
import { DocxSpec } from '@/models/DocxSpec';

export async function GET() {
  try {
    await connectToDatabase();

    // 1. Get all MFC codes from the main Formula (master database)
    const formulas = await Formula.find({}).lean();

    // 2. Get all mfcNo values present in the DocxSpec (Specs Data) table
    const docxSpecs = await DocxSpec.find(
      { mfcNo: { $exists: true, $nin: [null, ''] } },
      { mfcNo: 1, productCode: 1, specificationNo: 1, fileName: 1 }
    ).lean();

    // Build a Set of normalised mfcNo values from DocxSpec for O(1) lookup
    const specMfcSet = new Set<string>(
      docxSpecs
        .map((s) => (s.mfcNo ?? '').trim().toUpperCase())
        .filter(Boolean)
    );

    // Also build a Set of productCodes from DocxSpec (secondary match)
    const specProductCodeSet = new Set<string>(
      docxSpecs
        .map((s) => (s.productCode ?? '').trim().toUpperCase())
        .filter(Boolean)
    );

    // 3. Find formulas whose masterCardNo is NOT in DocxSpec
    const notFoundEntries = formulas.filter((formula) => {
      const masterCardNo = (
        formula.masterFormulaDetails?.masterCardNo ?? ''
      )
        .trim()
        .toUpperCase();
      const productCode = (
        formula.masterFormulaDetails?.productCode ?? ''
      )
        .trim()
        .toUpperCase();

      const mfcInSpecs = masterCardNo && specMfcSet.has(masterCardNo);
      const productCodeInSpecs =
        productCode && specProductCodeSet.has(productCode);

      // File is "not found" if neither MFC nor product code appears in DocxSpec
      return !mfcInSpecs && !productCodeInSpecs;
    });

    // 4. Shape the response
    const items = notFoundEntries.map((formula) => ({
      masterCardNo: formula.masterFormulaDetails?.masterCardNo ?? '',
      productCode: formula.masterFormulaDetails?.productCode ?? '',
      productName: formula.masterFormulaDetails?.productName ?? '',
      specification: formula.masterFormulaDetails?.specification ?? '',
      revisionNo: formula.masterFormulaDetails?.revisionNo ?? '',
      status: 'File Not Found',
    }));

    return NextResponse.json({
      success: true,
      totalInDatabase: formulas.length,
      totalInSpecs: docxSpecs.length,
      notFoundCount: items.length,
      items,
    });
  } catch (error) {
    console.error('MFC Not Found API Error:', error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : 'Unknown error occurred',
      },
      { status: 500 }
    );
  }
}
