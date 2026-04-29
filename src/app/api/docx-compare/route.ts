import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { Formula } from '@/models/Formula';
import { DocxSpec } from '@/models/DocxSpec';

interface MissingEntry {
  masterCardNo: string;
  productCode: string;
  productName: string;
  specification: string;
  revisionNo: string;
  missingMfc: boolean;
  missingProductCode: boolean;
}

/**
 * GET /api/docx-compare
 * Compare Formula Master DB against DOCX Specifications DB
 * Returns MFCs/Product Codes that exist in Formula but NOT in DOCX specs
 */
export async function GET() {
  try {
    await connectToDatabase();

    // 1. Get all Formulas from DB
    const formulas = await Formula.find({}).lean();
    
    // 2. Get all DOCX specs from DB
    const docxSpecs = await DocxSpec.find({}).lean();
    
    // 3. Build sets of MFC and Product Codes from DOCX specs
    const docxMfcSet = new Set<string>();
    const docxProductCodeSet = new Set<string>();
    
    for (const spec of docxSpecs) {
      if (spec.mfcNo) {
        docxMfcSet.add(spec.mfcNo.toUpperCase().trim());
      }
      if (spec.productCode) {
        docxProductCodeSet.add(spec.productCode.toUpperCase().trim());
      }
    }
    
    // 4. Find Formulas NOT in DOCX specs - with detailed breakdown
    const allEntries: MissingEntry[] = [];
    const missingMfcOnly: MissingEntry[] = [];
    const missingProductCodeOnly: MissingEntry[] = [];
    const missingBoth: MissingEntry[] = [];
    const foundInDocx: MissingEntry[] = [];
    
    for (const formula of formulas) {
      const masterCardNo = formula.masterFormulaDetails?.masterCardNo || '';
      const productCode = formula.masterFormulaDetails?.productCode || '';
      
      // Check if this formula exists in DOCX specs
      const mfcMatch = masterCardNo && docxMfcSet.has(masterCardNo.toUpperCase().trim());
      const productCodeMatch = productCode && docxProductCodeSet.has(productCode.toUpperCase().trim());
      
      const entry: MissingEntry = {
        masterCardNo,
        productCode,
        productName: formula.masterFormulaDetails?.productName || '',
        specification: formula.masterFormulaDetails?.specification || '',
        revisionNo: formula.masterFormulaDetails?.revisionNo || '',
        missingMfc: !mfcMatch && !!masterCardNo,
        missingProductCode: !productCodeMatch && !!productCode,
      };
      
      allEntries.push(entry);
      
      if (mfcMatch && productCodeMatch) {
        foundInDocx.push(entry);
      } else if (!mfcMatch && !productCodeMatch) {
        missingBoth.push(entry);
      } else if (!mfcMatch && productCodeMatch) {
        missingMfcOnly.push(entry);
      } else if (mfcMatch && !productCodeMatch) {
        missingProductCodeOnly.push(entry);
      }
    }
    
    // Get unique product codes from Formula Master that are NOT in DOCX
    const formulaProductCodes = new Set<string>();
    for (const formula of formulas) {
      const pc = formula.masterFormulaDetails?.productCode;
      if (pc) formulaProductCodes.add(pc.toUpperCase().trim());
    }
    
    const missingProductCodes: string[] = [];
    for (const pc of formulaProductCodes) {
      if (!docxProductCodeSet.has(pc)) {
        missingProductCodes.push(pc);
      }
    }
    
    // Get unique MFCs from Formula Master that are NOT in DOCX
    const formulaMfcs = new Set<string>();
    for (const formula of formulas) {
      const mfc = formula.masterFormulaDetails?.masterCardNo;
      if (mfc) formulaMfcs.add(mfc.toUpperCase().trim());
    }
    
    const missingMfcs: string[] = [];
    for (const mfc of formulaMfcs) {
      if (!docxMfcSet.has(mfc)) {
        missingMfcs.push(mfc);
      }
    }
    
    return NextResponse.json({
      success: true,
      summary: {
        totalInFormulaMaster: formulas.length,
        totalInDocxSpecs: docxSpecs.length,
        uniqueProductCodesInFormula: formulaProductCodes.size,
        uniqueMfcsInFormula: formulaMfcs.size,
        uniqueProductCodesInDocx: docxProductCodeSet.size,
        uniqueMfcsInDocx: docxMfcSet.size,
        foundInDocx: foundInDocx.length,
        missingBoth: missingBoth.length,
        missingMfcOnly: missingMfcOnly.length,
        missingProductCodeOnly: missingProductCodeOnly.length,
        missingProductCodesCount: missingProductCodes.length,
        missingMfcsCount: missingMfcs.length,
      },
      // Detailed entries
      missingBoth,
      missingMfcOnly,
      missingProductCodeOnly,
      foundInDocx,
      // Simple lists of missing codes
      missingProductCodes: missingProductCodes.sort(),
      missingMfcs: missingMfcs.sort(),
    });

  } catch (error) {
    console.error('DOCX Compare Error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error occurred' 
      },
      { status: 500 }
    );
  }
}
