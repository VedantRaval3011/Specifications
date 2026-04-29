/**
 * API Endpoint: Process a periodic revision
 * 
 * POST /api/revision-process
 * 
 * Body: {
 *   fileName: string,
 *   approver: string,
 *   reason?: string // default: "Periodic revision"
 * }
 * 
 * Performs:
 * 1. Creates backup of original document
 * 2. Calculates new version numbers and dates
 * 3. Updates header fields in document
 * 4. Appends revision history row
 * 5. Saves with new controlled name
 * 6. Logs to audit trail
 */

import { NextRequest, NextResponse } from 'next/server';
import * as path from 'path';
import * as fs from 'fs';
import connectDB from '@/lib/db';
import { DocxSpec } from '@/models/DocxSpec';
import { RevisionLog } from '@/models/RevisionLog';
import { 
  calculateRevisionUpdates,
  generateRevisionHistoryEntry,
  extractRevisionNumber,
  generateNewFileName,
} from '@/lib/revisionManager';
import { 
  processPeriodicRevision,
  HeaderUpdates,
} from '@/lib/docxWriter';

// Define the files directory path
const FILES_DIR = path.join(process.cwd(), 'files');

interface ProcessRequest {
  fileName: string;
  approver: string;
  reason?: string;
  reviewCycleYears?: number;
}

export async function POST(request: NextRequest) {
  try {
    await connectDB();
    
    const body: ProcessRequest = await request.json();
    const { fileName, approver, reason = 'Periodic revision', reviewCycleYears = 2 } = body;
    
    if (!fileName) {
      return NextResponse.json({
        success: false,
        error: 'fileName is required',
      }, { status: 400 });
    }
    
    if (!approver) {
      return NextResponse.json({
        success: false,
        error: 'approver is required',
      }, { status: 400 });
    }
    
    // Find the document in the database
    const docSpec = await DocxSpec.findOne({ fileName });
    
    if (!docSpec) {
      return NextResponse.json({
        success: false,
        error: `Document not found in database: ${fileName}`,
      }, { status: 404 });
    }
    
    // Construct the full file path
    const filePath = path.join(FILES_DIR, fileName);
    
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({
        success: false,
        error: `File not found on disk: ${filePath}`,
      }, { status: 404 });
    }
    
    // Current values
    const currentSpecNo = docSpec.specificationNo || '';
    const currentVersion = docSpec.versionNo || '1.0';
    const currentSupersedesNo = docSpec.supersedesNo || '';
    const currentEffectiveDate = docSpec.effectiveDate || '';
    const currentReviewDate = docSpec.reviewDate || '';
    
    // Calculate new values
    const currentDate = new Date();
    const updates = calculateRevisionUpdates(
      currentSpecNo,
      currentVersion,
      currentDate,
      reviewCycleYears
    );
    
    // Extract revision number for history entry
    const currentRevNo = extractRevisionNumber(currentSpecNo);
    const newRevNo = currentRevNo + 1;
    
    // Get the last Sr No from existing revision history
    // Sr. No. is typically the same as revision number + 1 (since first entry is Sr. No. 1, Rev 0)
    const lastSrNo = currentRevNo + 1;
    
    // Generate revision history entry
    const revisionEntry = generateRevisionHistoryEntry(
      lastSrNo,
      currentRevNo,
      updates.newSpecNo,
      docSpec.productCode || '',
      reason,
      currentDate.getFullYear()
    );
    
    // Generate new file name
    const newFileName = generateNewFileName(
      docSpec.productName,
      docSpec.productCode,
      newRevNo,
      path.extname(fileName)
    );
    
    // Prepare header updates
    const headerUpdates: HeaderUpdates = {
      specificationNo: updates.newSpecNo,
      supersedesNo: updates.newSupersedesNo,
      versionNo: updates.newVersion,
      effectiveDate: updates.newEffectiveDate,
      reviewDate: updates.newReviewDate,
    };
    
    // Process the revision
    const { backupPath, newFilePath } = await processPeriodicRevision(
      filePath,
      headerUpdates,
      revisionEntry,
      newFileName
    );
    
    // Create audit log entry
    const revisionLog = await RevisionLog.create({
      documentPath: filePath,
      fileName: fileName,
      productCode: docSpec.productCode,
      productName: docSpec.productName,
      mfcNo: docSpec.mfcNo,
      
      previousSpecNo: currentSpecNo,
      previousVersion: currentVersion,
      previousSupersedesNo: currentSupersedesNo,
      previousEffectiveDate: currentEffectiveDate,
      previousReviewDate: currentReviewDate,
      
      newSpecNo: updates.newSpecNo,
      newVersion: updates.newVersion,
      newSupersedesNo: updates.newSupersedesNo,
      newEffectiveDate: updates.newEffectiveDate,
      newReviewDate: updates.newReviewDate,
      
      revisionHistorySrNo: revisionEntry.srNo,
      revisionHistoryRevNo: revisionEntry.revisionNo,
      revisionHistoryYear: revisionEntry.year,
      
      revisedBy: approver,
      revisedAt: currentDate,
      reason,
      
      backupPath,
      newFilePath,
      
      status: 'completed',
    });
    
    // Update the DocxSpec record with new values
    await DocxSpec.findByIdAndUpdate(docSpec._id, {
      specificationNo: updates.newSpecNo,
      supersedesNo: updates.newSupersedesNo,
      versionNo: updates.newVersion,
      effectiveDate: updates.newEffectiveDate,
      reviewDate: updates.newReviewDate,
      fileName: newFileName,
    });
    
    return NextResponse.json({
      success: true,
      message: 'Periodic revision completed successfully',
      updates: {
        oldSpecNo: currentSpecNo,
        newSpecNo: updates.newSpecNo,
        oldVersion: currentVersion,
        newVersion: updates.newVersion,
        oldSupersedesNo: currentSupersedesNo,
        newSupersedesNo: updates.newSupersedesNo,
        oldEffectiveDate: currentEffectiveDate,
        newEffectiveDate: updates.newEffectiveDate,
        oldReviewDate: currentReviewDate,
        newReviewDate: updates.newReviewDate,
      },
      revisionHistory: {
        srNo: revisionEntry.srNo,
        revisionNo: revisionEntry.revisionNo,
        year: revisionEntry.year,
      },
      newFilePath,
      newFileName,
      backupPath,
      logId: revisionLog._id.toString(),
    });
    
  } catch (error) {
    console.error('Error processing periodic revision:', error);
    
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    }, { status: 500 });
  }
}

/**
 * GET /api/revision-process
 * 
 * Get revision logs (audit trail)
 */
export async function GET(request: NextRequest) {
  try {
    await connectDB();
    
    const { searchParams } = new URL(request.url);
    const productCode = searchParams.get('productCode');
    const status = searchParams.get('status');
    const limit = parseInt(searchParams.get('limit') || '50', 10);
    
    // Build query
    const query: Record<string, unknown> = {};
    if (productCode) query.productCode = productCode;
    if (status) query.status = status;
    
    const logs = await RevisionLog.find(query)
      .sort({ revisedAt: -1 })
      .limit(limit)
      .lean();
    
    return NextResponse.json({
      success: true,
      logs,
      total: logs.length,
    });
    
  } catch (error) {
    console.error('Error fetching revision logs:', error);
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
      logs: [],
    }, { status: 500 });
  }
}
