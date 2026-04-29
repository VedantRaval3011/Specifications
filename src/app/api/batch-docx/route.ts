/**
 * Batch DOCX Generation API
 * 
 * Handles:
 * - GET: Fetch batch summary (unique effectiveBatchNo with product counts)
 * - POST: Validate, Preview, or Generate DOCX files based on action
 */

import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import connectToDatabase from '@/lib/db';
import ProductMaster from '@/models/ProductMaster';
import { DocxSpec } from '@/models/DocxSpec';
import Formula from '@/models/Formula';
import docxParser from '@/lib/docxParser';
import { updateHeaderFields, saveAsNewRevision, createBackup } from '@/lib/docxWriter';

const FILES_DIR = path.join(process.cwd(), 'files');

// Ensure files directory exists
if (!fs.existsSync(FILES_DIR)) {
  fs.mkdirSync(FILES_DIR, { recursive: true });
}

interface BatchSummary {
  batchNo: string;
  productCount: number;
  products: {
    productCode: string;
    productName?: string;
  }[];
}

interface ValidationResult {
  valid: boolean;
  productCode?: string;
  productName?: string;
  mfcNo?: string;
  specificationNo?: string;
  errors: string[];
  warnings: string[];
}

interface GenerationResult {
  success: boolean;
  generatedFiles: string[];
  errors: { productCode: string; error: string }[];
}

/**
 * GET - Fetch batch summary
 * Returns unique effectiveBatchNo values with product counts
 */
export async function GET() {
  try {
    await connectToDatabase();
    
    // Get all products with effectiveBatchNo
    const products = await ProductMaster.find({ 
      effectiveBatchNo: { $exists: true, $nin: [null, ''] } 
    }).select('productCode productName effectiveBatchNo').lean();
    
    // Group by effectiveBatchNo
    const batchMap = new Map<string, BatchSummary>();
    
    for (const product of products) {
      const batchNo = product.effectiveBatchNo as string;
      
      if (!batchMap.has(batchNo)) {
        batchMap.set(batchNo, {
          batchNo,
          productCount: 0,
          products: []
        });
      }
      
      const batch = batchMap.get(batchNo)!;
      batch.productCount++;
      batch.products.push({
        productCode: product.productCode,
        productName: product.productName
      });
    }
    
    // Convert to array and sort by batch number
    const batches = Array.from(batchMap.values()).sort((a, b) => 
      a.batchNo.localeCompare(b.batchNo, undefined, { numeric: true })
    );
    
    return NextResponse.json({
      success: true,
      totalBatches: batches.length,
      batches
    });
    
  } catch (error) {
    console.error('Error fetching batch summary:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch batch summary', details: String(error) },
      { status: 500 }
    );
  }
}

/**
 * POST - Handle validate, preview, or generate actions
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action } = body;
    
    switch (action) {
      case 'get-batch-data':
        return handleGetBatchData(body);
      case 'find-parent':
        return handleFindParent(body);
      case 'validate':
        return handleValidate(body);
      case 'preview':
        return handlePreview(body);
      case 'generate':
        return handleGenerateV2(body);
      default:
        return NextResponse.json(
          { success: false, error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error('Error in batch-docx POST:', error);
    return NextResponse.json(
      { success: false, error: 'Request failed', details: String(error) },
      { status: 500 }
    );
  }
}

/**
 * Find parent DOCX file automatically from DocxSpec database
 * Matches products in the batch with existing DOCX specs
 * Also validates the parent DOCX for required fields - blocks if errors exist
 */
async function handleFindParent(body: { batchNo: string }): Promise<NextResponse> {
  const { batchNo } = body;
  
  if (!batchNo) {
    return NextResponse.json(
      { success: false, error: 'batchNo is required' },
      { status: 400 }
    );
  }
  
  await connectToDatabase();
  
  // Get all products in this batch
  const batchProducts = await ProductMaster.find({ 
    effectiveBatchNo: batchNo 
  }).select('productCode productName').lean();
  
  if (batchProducts.length === 0) {
    return NextResponse.json({
      success: false,
      error: `No products found for batch ${batchNo}`
    });
  }
  
  // Get product codes for this batch
  const productCodes = batchProducts.map(p => p.productCode);
  
  // Find existing DOCX specs that match any product in this batch
  const matchingSpecs = await DocxSpec.find({
    productCode: { $in: productCodes }
  }).lean();
  
  if (matchingSpecs.length === 0) {
    return NextResponse.json({
      success: false,
      error: `No DOCX file found for any product in batch ${batchNo}. Please import a DOCX file first.`,
      batchProducts: batchProducts.map(p => ({
        productCode: p.productCode,
        productName: p.productName
      }))
    });
  }
  
  // Use the first matching DOCX as the parent template
  const parentSpec = matchingSpecs[0];
  
  // Verify the file exists
  const filePath = path.join(FILES_DIR, parentSpec.fileName);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({
      success: false,
      error: `DOCX file not found on disk: ${parentSpec.fileName}. File may have been moved or deleted.`
    });
  }
  
  // ========== VALIDATION: Check for missing required fields ==========
  const validationErrors: string[] = [];
  const validationWarnings: string[] = [];
  
  // Required fields that must be present
  if (!parentSpec.productCode) {
    validationErrors.push('Product Code is missing');
  }
  if (!parentSpec.specificationNo) {
    validationErrors.push('Specification No is missing');
  }
  if (!parentSpec.versionNo) {
    validationWarnings.push('Version No is missing');
  }
  if (!parentSpec.effectiveDate) {
    validationErrors.push('Effective Date is missing');
  }
  if (!parentSpec.reviewDate) {
    validationErrors.push('Review Date is missing');
  }
  
  // Also parse the actual file to check for parsing errors
  try {
    const extracted = await docxParser.parseDocxFile(filePath);
    
    // Check if extracted data matches expected values
    if (!extracted.productCode) {
      validationErrors.push('Product Code could not be read from DOCX header');
    }
    if (!extracted.specificationNo) {
      validationWarnings.push('Specification No could not be read from DOCX header');
    }
    if (!extracted.effectiveDate) {
      validationErrors.push('Effective Date could not be read from DOCX header');
    }
    if (!extracted.reviewDate) {
      validationErrors.push('Review Date could not be read from DOCX header');
    }
  } catch (parseError) {
    validationErrors.push(`Failed to parse DOCX file: ${String(parseError)}`);
  }
  
  // Block generation if there are validation errors
  if (validationErrors.length > 0) {
    return NextResponse.json({
      success: false,
      hasValidationErrors: true,
      error: `Parent DOCX has errors that must be fixed before generating others`,
      parent: {
        fileName: parentSpec.fileName,
        productCode: parentSpec.productCode,
        productName: parentSpec.productName || parentSpec.mfcName,
      },
      validationErrors,
      validationWarnings,
      suggestion: `Please fix the errors in "${parentSpec.fileName}" before generating DOCX files for other products.`
    });
  }
  
  // Get products to generate (excluding the parent)
  const productsToGenerate = batchProducts.filter(p => p.productCode !== parentSpec.productCode);
  
  return NextResponse.json({
    success: true,
    batchNo,
    parentFound: true,
    parent: {
      fileName: parentSpec.fileName,
      productCode: parentSpec.productCode,
      productName: parentSpec.productName || parentSpec.mfcName,
      specificationNo: parentSpec.specificationNo,
      mfcNo: parentSpec.mfcNo
    },
    validationErrors: [],
    validationWarnings,
    totalInBatch: batchProducts.length,
    productsToGenerate: productsToGenerate.map(p => ({
      productCode: p.productCode,
      productName: p.productName
    })),
    availableParents: matchingSpecs.map(s => ({
      fileName: s.fileName,
      productCode: s.productCode,
      productName: s.productName || s.mfcName
    }))
  });
}

/**
 * Validate parent DOCX file
 */
async function handleValidate(body: { fileName: string }): Promise<NextResponse> {
  const { fileName } = body;
  
  if (!fileName) {
    return NextResponse.json(
      { success: false, error: 'fileName is required' },
      { status: 400 }
    );
  }
  
  const filePath = path.join(FILES_DIR, fileName);
  
  if (!fs.existsSync(filePath)) {
    return NextResponse.json(
      { success: false, error: `File not found: ${fileName}` },
      { status: 404 }
    );
  }
  
  try {
    // Parse the DOCX file
    const extracted = await docxParser.parseDocxFile(filePath);
    
    const result: ValidationResult = {
      valid: true,
      productCode: extracted.productCode,
      productName: extracted.productName,
      mfcNo: extracted.mfcNo,
      specificationNo: extracted.specificationNo,
      errors: [],
      warnings: []
    };
    
    // Check required fields
    if (!extracted.productCode) {
      result.errors.push('Product Code is missing in the DOCX header');
      result.valid = false;
    }
    
    if (!extracted.productName && !extracted.mfcName) {
      result.warnings.push('Product Name/MFC Name is missing in the DOCX header');
    }
    
    if (!extracted.specificationNo) {
      result.warnings.push('Specification No is missing in the DOCX header');
    }
    
    if (!extracted.effectiveDate) {
      result.warnings.push('Effective Date is missing in the DOCX header');
    }
    
    if (!extracted.reviewDate) {
      result.warnings.push('Review Date is missing in the DOCX header');
    }
    
    return NextResponse.json({
      success: true,
      validation: result,
      extractedData: extracted
    });
    
  } catch (error) {
    return NextResponse.json({
      success: false,
      validation: {
        valid: false,
        errors: [`Failed to parse DOCX: ${String(error)}`],
        warnings: []
      }
    });
  }
}

/**
 * Get preview of files to be generated
 */
async function handlePreview(body: { batchNo: string; parentProductCode: string }): Promise<NextResponse> {
  const { batchNo, parentProductCode } = body;
  
  if (!batchNo) {
    return NextResponse.json(
      { success: false, error: 'batchNo is required' },
      { status: 400 }
    );
  }
  
  await connectToDatabase();
  
  // Get all products in this batch
  const products = await ProductMaster.find({ 
    effectiveBatchNo: batchNo 
  }).select('productCode productName effectiveBatchNo').lean();
  
  // Filter out the parent product if provided
  const productsToGenerate = parentProductCode 
    ? products.filter(p => p.productCode !== parentProductCode)
    : products;
  
  return NextResponse.json({
    success: true,
    batchNo,
    parentProductCode,
    totalInBatch: products.length,
    filesToGenerate: productsToGenerate.length,
    products: productsToGenerate.map(p => ({
      productCode: p.productCode,
      productName: p.productName,
      effectiveBatchNo: p.effectiveBatchNo
    }))
  });
}

/**
 * Generate DOCX files for all products in a batch
 */
async function handleGenerate(body: { 
  batchNo: string; 
  parentFileName: string;
  products: { productCode: string; productName?: string }[];
}): Promise<NextResponse> {
  const { batchNo, parentFileName, products } = body;
  
  if (!batchNo || !parentFileName || !products || products.length === 0) {
    return NextResponse.json(
      { success: false, error: 'batchNo, parentFileName, and products are required' },
      { status: 400 }
    );
  }
  
  const parentPath = path.join(FILES_DIR, parentFileName);
  
  if (!fs.existsSync(parentPath)) {
    return NextResponse.json(
      { success: false, error: `Parent file not found: ${parentFileName}` },
      { status: 404 }
    );
  }
  
  const result: GenerationResult = {
    success: true,
    generatedFiles: [],
    errors: []
  };
  
  // Create a backup of the parent file first
  try {
    await createBackup(parentPath);
  } catch (backupError) {
    console.warn('Could not create backup:', backupError);
  }
  
  // Generate file for each product
  for (const product of products) {
    try {
      // Generate new filename based on product code
      const ext = path.extname(parentFileName);
      const baseName = path.basename(parentFileName, ext);
      
      // Create new filename: baseName_productCode.docx
      const newFileName = `${product.productCode}_generated${ext}`;
      const newFilePath = path.join(FILES_DIR, newFileName);
      
      // Check if file already exists
      if (fs.existsSync(newFilePath)) {
        result.errors.push({
          productCode: product.productCode,
          error: `File already exists: ${newFileName}`
        });
        continue;
      }
      
      // Copy parent file to new location
      fs.copyFileSync(parentPath, newFilePath);
      
      // Update the header fields in the new file
      await updateHeaderFields(newFilePath, {
        productCode: product.productCode,
        productName: product.productName,
        mfcName: product.productName // Use productName as MFC Name as well
      });
      
      result.generatedFiles.push(newFileName);
      
    } catch (error) {
      console.error(`Error generating file for ${product.productCode}:`, error);
      result.errors.push({
        productCode: product.productCode,
        error: String(error)
      });
    }
  }
  
  // Update success flag if there were any errors
  if (result.errors.length > 0 && result.generatedFiles.length === 0) {
    result.success = false;
  }
  
  return NextResponse.json({
    success: result.success,
    batchNo,
    totalRequested: products.length,
    generated: result.generatedFiles.length,
    failed: result.errors.length,
    generatedFiles: result.generatedFiles,
    errors: result.errors
  });
}

/**
 * Enriched product data interface for tabular view
 */
interface EnrichedProduct {
  srNo: number;
  productCode: string;
  productName: string;
  mfcCode: string;
  mfcName: string;
  bprProductCode: string;
  brandGeneric: string;
  remark: string;
  testType: string; // effectiveBatchNo
  versionNo: number;
  isMaster: boolean;
  status: 'green' | 'yellow' | 'red';
  hasExistingSpec: boolean;
}

/**
 * Get enriched batch data for tabular view
 * Joins ProductMaster with Formula (for MFC) and DocxSpec (for version)
 */
/**
 * Get enriched batch data for tabular view
 * Joins ProductMaster with Formula (for MFC) and DocxSpec (for version)
 */
async function handleGetBatchData(body: { batchNo?: string; mfcFilter?: string }): Promise<NextResponse> {
  const { batchNo, mfcFilter } = body;
  
  await connectToDatabase();
  
  // Build query - if batchNo provided, filter by it
  const query: Record<string, unknown> = {};
  if (batchNo) {
    query.effectiveBatchNo = batchNo;
  } else {
    // Get all products with effectiveBatchNo
    query.effectiveBatchNo = { $exists: true, $nin: [null, ''] };
  }
  
  // Get all products
  const products = await ProductMaster.find(query)
    .select('productCode productName effectiveBatchNo masterCardNumber')
    .lean();
  
  if (products.length === 0) {
    return NextResponse.json({
      success: true,
      products: [],
      mfcGroups: [],
      stats: { total: 0, withSpec: 0, withoutSpec: 0 }
    });
  }
  
  // Brand name to MFC code mapping for products not in Formula database
  // These are known brand names that should map to specific MFC codes
  const brandToMfcMap = new Map<string, { mfcCode: string; mfcName: string }>([
    // CLER VISION is Carmellose Sodium Eye Drops
    ['cler vision', { mfcCode: 'MFC/IB/DCS041.09', mfcName: 'CARMELLOSE SODIUM EYE DROPS.' }],
  ]);
  
  // Normalize Helper
  const normalizeName = (name: string): string => {
    if (!name) return '';
    return name.toLowerCase()
      // Remove content in parentheses e.g. (ANGOLA), (NP), (INDIANA)
      .replace(/\s*\([^)]*\)/g, '')
      // Remove dosage/pack info e.g. 5GM, 10ML, 0.5%, 3.0%W/W (including when attached)
      .replace(/\d+(\.\d+)?\s*(gm|ml|mg|%|w\/v|w\/w)/gi, '')
      // Remove common suffixes (NP, DHS, TP, LL, etc) - can be attached or standalone
      .replace(/(np|dhs|tp|ll|res)$/gi, '')  // At end of string
      .replace(/(np|dhs|tp|ll|res)\b/gi, '') // As standalone words
      // Remove standard suffixes
      .replace(/\b(usp|bp|ip)\b/g, '')
      // Standardize forms - handle patterns with or without spaces
      .replace(/\bophthalmic\b/g, 'oph')
      .replace(/\beye\s*\/\s*ear\s*(drops?|drop)?\b/gi, 'eed')  // eye/ear drops -> eed (drops optional)
      .replace(/\beye\s*(drops?|drop)\b/gi, 'ed')  // eye drops -> ed
      .replace(/\bear\s*(drops?|drop)\b/gi, 'ead')  // ear drops -> ead
      .replace(/\beye\s+ointment\b/g, 'oph oint')
      .replace(/\bointment\b/g, 'oint')
      .replace(/\boph\s+oint\b/g, 'oph oint')
      .replace(/\bsolution\b/g, 'sol')
      .replace(/\bsuspension\b/g, 'susp')
      // Collapse spaces
      .replace(/\s+/g, ' ')
      .trim();
  };

  // Fetch ALL formula data to ensure we can match by name if code fails
  // Since the collection is small (~650 items), this is efficient
  const formulaData = await Formula.find({}).lean();
  
  // Create MFC lookup maps
  const mfcCodeMap = new Map<string, string>();
  const mfcNameMap = new Map<string, string>();
  const mfcToNameMap = new Map<string, string>(); // MFC Code -> Formula Name
  
  for (const formula of formulaData) {
    const details = formula.masterFormulaDetails;
    if (details?.masterCardNo) {
      const code = details.masterCardNo;
      
      // Store Formula Name for this MFC Code
      if (details.productName && !mfcToNameMap.has(code)) {
        mfcToNameMap.set(code, details.productName);
      }

      // Map by Product Code (Normalized)
      if (details.productCode) {
        mfcCodeMap.set(details.productCode.trim().toUpperCase(), code);
      }
      
      // Map by Product Name (Normalized)
      if (details.productName) {
        const normName = normalizeName(details.productName);
        if (normName && !mfcNameMap.has(normName)) {
           mfcNameMap.set(normName, code);
        }
      }
    }
  }
  
  // Get product codes for spec lookups
  const productCodes = products.map(p => p.productCode);
  
  // Fetch existing DocxSpec entries for version info
  const existingSpecs = await DocxSpec.find({
    productCode: { $in: productCodes }
  }).select('productCode versionNo mfcNo fileName').lean();
  
  // Create spec lookup map
  const specMap = new Map<string, { versionNo: string; mfcNo: string; fileName: string }>();
  for (const spec of existingSpecs) {
    if (spec.productCode) {
      specMap.set(spec.productCode, {
        versionNo: spec.versionNo || '0',
        mfcNo: spec.mfcNo || '',
        fileName: spec.fileName
      });
    }
  }
  
  // Identify masters per Effective Batch No (Test Type)
  const batchMasters = new Map<string, string>(); // effectiveBatchNo -> masterProductCode
  
  for (const product of products) {
    const batchKey = product.effectiveBatchNo as string;
    // If we haven't found a master for this batch yet, and this product has a spec, make it master
    if (!batchMasters.has(batchKey) && specMap.has(product.productCode)) {
      batchMasters.set(batchKey, product.productCode);
    }
  }
  
  // Build enriched product list with TWO-PASS MFC resolution
  // PASS 1: Resolve MFCs using Formula data
  const unsortedProducts: EnrichedProduct[] = [];
  const normNameToMfc = new Map<string, string>(); // For second pass lookup
  
  for (const product of products) {
    // Determine MFC Code:
    // 1. Try exact code match
    // 2. Try normalized name match
    // 3. Fallback to ProductMaster's masterCardNumber
    
    let mfcCode = '';
    const codeKey = product.productCode?.trim().toUpperCase();
    
    // 1. Code Match
    if (codeKey && mfcCodeMap.has(codeKey)) {
      mfcCode = mfcCodeMap.get(codeKey)!;
    }
    
    // 2. Name Match (if no code match or empty)
    if (!mfcCode && product.productName) {
      const normName = normalizeName(product.productName);
      if (mfcNameMap.has(normName)) {
        mfcCode = mfcNameMap.get(normName)!;
      }
    }
    
    // 2.5 Brand Name Match (check known brand name mappings)
    let brandMfcName = '';
    if (!mfcCode && product.productName) {
      const lowerName = product.productName.toLowerCase();
      for (const [brand, mapping] of brandToMfcMap) {
        if (lowerName.includes(brand)) {
          mfcCode = mapping.mfcCode;
          brandMfcName = mapping.mfcName;
          break;
        }
      }
    }
    
    // 3. Fallback
    if (!mfcCode) {
      mfcCode = product.masterCardNumber || '';
    }

    // Store normalized name to MFC mapping for second pass
    if (mfcCode && product.productName) {
      const normName = normalizeName(product.productName);
      if (normName && !normNameToMfc.has(normName)) {
        normNameToMfc.set(normName, mfcCode);
      }
    }

    const mfcName = brandMfcName || (mfcCode ? (mfcToNameMap.get(mfcCode) || '') : '');
    const existingSpec = specMap.get(product.productCode);
    const hasExistingSpec = !!existingSpec;
    const batchKey = product.effectiveBatchNo as string;
    
    // Determine status based on data completeness
    let status: 'green' | 'yellow' | 'red' = 'green';
    if (!product.effectiveBatchNo) {
      status = 'red';
    } else if (!product.effectiveBatchNo || product.effectiveBatchNo === '0') {
      // Changed logic slightly: 0 or empty is yellow, but here just 0
      status = 'yellow';
    } else if (!mfcCode) {
      // Missing MFC is warning? user didn't specify, keeping logic simple
      status = 'yellow'; 
    }
    
    // Check if this is the master for its batch
    const isMaster = batchMasters.get(batchKey) === product.productCode;
    
    unsortedProducts.push({
      srNo: 0, // Assigned later
      productCode: product.productCode,
      productName: product.productName || '',
      mfcCode,
      mfcName,
      bprProductCode: product.productCode,
      brandGeneric: product.productName || '',
      remark: '',
      testType: product.effectiveBatchNo || '',
      versionNo: hasExistingSpec ? parseInt(existingSpec.versionNo || '0', 10) : 0,
      isMaster,
      status,
      hasExistingSpec
    });
  }
  
  // PASS 2: Fill in missing MFCs using normalized names from resolved products
  for (const product of unsortedProducts) {
    if (!product.mfcCode && product.productName) {
      const normName = normalizeName(product.productName);
      if (normNameToMfc.has(normName)) {
        product.mfcCode = normNameToMfc.get(normName)!;
        product.mfcName = mfcToNameMap.get(product.mfcCode) || '';
        // Update status if we found an MFC
        if (product.status === 'yellow' && product.testType && product.testType !== '0') {
          product.status = 'green';
        }
      }
    }
  }
  
  // Sort by MFC to Group Them
  unsortedProducts.sort((a, b) => {
    // Put products with NO MFC at the end
    if (!a.mfcCode && b.mfcCode) return 1;
    if (a.mfcCode && !b.mfcCode) return -1;
    
    const mfcCompare = (a.mfcCode || '').localeCompare(b.mfcCode || '');
    if (mfcCompare !== 0) return mfcCompare;
    
    return a.productName.localeCompare(b.productName);
  });
  
  // Apply MFC filter if provided
  let filteredProducts = unsortedProducts;
  if (mfcFilter) {
    filteredProducts = unsortedProducts.filter(p => p.mfcCode === mfcFilter);
  }
  
  // Group by MFC and Assign SR NO
  const mfcGroups = new Map<string, EnrichedProduct[]>();
  const finalProductOrder: EnrichedProduct[] = [];
  let groupCounter = 1;
  
  for (const product of filteredProducts) {
    const mfcKey = product.mfcCode || 'NO_MFC';
    if (!mfcGroups.has(mfcKey)) {
      mfcGroups.set(mfcKey, []);
    }
    mfcGroups.get(mfcKey)!.push(product);
  }
  
  // Iterate groups in order of appearance (maintained by Map insertion order from sorted list)
  for (const [mfcKey, groupProducts] of mfcGroups) {
    const thisGroupSrNo = (mfcKey === 'NO_MFC') ? 0 : groupCounter++;
    
    for (const p of groupProducts) {
      p.srNo = thisGroupSrNo;
      finalProductOrder.push(p);
    }
  }
  
  // Convert MFC groups to array
  const mfcGroupsArray = Array.from(mfcGroups.entries()).map(([mfcCode, prods]) => ({
    mfcCode,
    count: prods.length,
    products: prods
  }));
  
  // Stats
  const stats = {
    total: finalProductOrder.length,
    withSpec: finalProductOrder.filter(p => p.hasExistingSpec).length,
    withoutSpec: finalProductOrder.filter(p => !p.hasExistingSpec).length,
    mfcCount: mfcGroups.size
  };
  
  return NextResponse.json({
    success: true,
    batchNo: batchNo || 'all',
    masterProductCode: null, 
    products: finalProductOrder,
    mfcGroups: mfcGroupsArray,
    stats
  });
}

/**
 * Generate DOCX files with version tracking and MFC update
 * Automatically finds the template (parent) DOCX based on the product's effectiveBatchNo
 */
/**
 * Generate DOCX files with version tracking and MFC update
 * Automatically finds the template (parent) DOCX based on the product's effectiveBatchNo
 */
async function handleGenerateV2(body: { 
  parentFileName?: string; 
  products: { productCode: string; productName?: string; mfcCode?: string }[];
  mode?: 'all' | 'by-mfc' | 'selected';
}): Promise<NextResponse> {
  const { parentFileName: manualParentName, products, mode = 'selected' } = body;
  
  if (!products || products.length === 0) {
    return NextResponse.json(
      { success: false, error: 'products list is required' },
      { status: 400 }
    );
  }
  
  await connectToDatabase();
  
  // 1. Get Effective Batch No for all requested products
  const productCodes = products.map(p => p.productCode);
  const productsMasterInfo = await ProductMaster.find({
    productCode: { $in: productCodes }
  }).select('productCode effectiveBatchNo').lean();
  
  const productBatchMap = new Map<string, string>(); // productCode -> effectiveBatchNo
  const distinctBatchNos = new Set<string>();
  
  for (const p of productsMasterInfo) {
    if (p.effectiveBatchNo) {
      productBatchMap.set(p.productCode, p.effectiveBatchNo);
      distinctBatchNos.add(p.effectiveBatchNo);
    }
  }
  
  // 2. Find Master Templates for these batches
  // Look for any product in these batches that has a DocxSpec
  const templateCandidates = await ProductMaster.find({
    effectiveBatchNo: { $in: Array.from(distinctBatchNos) }
  }).select('productCode effectiveBatchNo').lean();
  
  const candidateCodes = templateCandidates.map(c => c.productCode);
  
  // Check which of these candidates have a DocxSpec
  const existingSpecs = await DocxSpec.find({
    productCode: { $in: candidateCodes }
  }).select('productCode fileName').lean();
  
  // Map batch -> template filename
  const batchTemplateMap = new Map<string, string>();
  
  const codeToBatch = new Map<string, string>();
  for (const c of templateCandidates) {
    if (c.effectiveBatchNo) codeToBatch.set(c.productCode, c.effectiveBatchNo);
  }
  
  for (const spec of existingSpecs) {
    if (spec.productCode && spec.fileName) {
      const batch = codeToBatch.get(spec.productCode);
      if (batch && !batchTemplateMap.has(batch)) {
        batchTemplateMap.set(batch, spec.fileName);
      }
    }
  }
  
  const result: GenerationResult = {
    success: true,
    generatedFiles: [],
    errors: []
  };
  
  // Process each product
  for (const product of products) {
    try {
      const batchNo = productBatchMap.get(product.productCode);
      
      // Determine template to use
      let templateName = manualParentName;
      
      if (!templateName && batchNo && batchTemplateMap.has(batchNo)) {
        templateName = batchTemplateMap.get(batchNo);
      }
      
      if (!templateName) {
        throw new Error(`No template found for product ${product.productCode} (Batch: ${batchNo || 'Unknown'})`);
      }
      
      const parentPath = path.join(FILES_DIR, templateName!);
      if (!fs.existsSync(parentPath)) {
         throw new Error(`Template file not found: ${templateName}`);
      }
      
      // Check if spec already exists to determine version
      const existingSpec = await DocxSpec.findOne({ 
        productCode: product.productCode 
      });
      
      const newVersion = existingSpec 
        ? (parseInt(existingSpec.versionNo || '0', 10) + 1) 
        : 0;
      
      // Generate new filename
      const ext = path.extname(templateName!);
      const newFileName = `${product.productCode}_v${newVersion}${ext}`;
      const newFilePath = path.join(FILES_DIR, newFileName);
      
      // Copy File Logic
      if (fs.existsSync(newFilePath)) {
        const timestamp = Date.now();
        const altFileName = `${product.productCode}_v${newVersion}_${timestamp}${ext}`;
        const altFilePath = path.join(FILES_DIR, altFileName);
        
        fs.copyFileSync(parentPath, altFilePath);
        
        await updateHeaderFields(altFilePath, {
          productCode: product.productCode,
          productName: product.productName,
          mfcName: product.mfcCode || product.productName
        });
        
        await DocxSpec.findOneAndUpdate(
          { productCode: product.productCode },
          {
            $set: {
              productCode: product.productCode,
              productName: product.productName,
              mfcNo: product.mfcCode || '',
              versionNo: String(newVersion),
              fileName: altFileName,
              parsedAt: new Date(),
              uniqueKey: `${product.mfcCode || ''}|${product.productCode}|v${newVersion}`
            }
          },
          { upsert: true, new: true }
        );
        
        result.generatedFiles.push(altFileName);
      } else {
        fs.copyFileSync(parentPath, newFilePath);
        
        await updateHeaderFields(newFilePath, {
          productCode: product.productCode,
          productName: product.productName,
          mfcName: product.mfcCode || product.productName
        });
        
        await DocxSpec.findOneAndUpdate(
          { productCode: product.productCode },
          {
            $set: {
              productCode: product.productCode,
              productName: product.productName,
              mfcNo: product.mfcCode || '',
              versionNo: String(newVersion),
              fileName: newFileName,
              parsedAt: new Date(),
              uniqueKey: `${product.mfcCode || ''}|${product.productCode}|v${newVersion}`
            }
          },
          { upsert: true, new: true }
        );
        
        result.generatedFiles.push(newFileName);
      }
      
    } catch (error) {
      console.error(`Error generating file for ${product.productCode}:`, error);
      result.errors.push({
        productCode: product.productCode,
        error: String(error)
      });
    }
  }
  
  if (result.errors.length > 0 && result.generatedFiles.length === 0) {
    result.success = false;
  }
  
  return NextResponse.json({
    success: result.success,
    mode,
    totalRequested: products.length,
    generated: result.generatedFiles.length,
    failed: result.errors.length,
    generatedFiles: result.generatedFiles,
    errors: result.errors
  });
}
