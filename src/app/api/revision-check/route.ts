/**
 * API Endpoint: Check for documents due for periodic revision
 * 
 * GET /api/revision-check
 * 
 * Returns a list of documents with reviewDate <= today
 */

import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import { DocxSpec } from '@/models/DocxSpec';
import { 
  checkReviewDue, 
  calculateDaysPastDue,
  DocumentDueForReview 
} from '@/lib/revisionManager';

export async function GET() {
  try {
    await connectDB();
    
    const currentDate = new Date();
    
    // Get all documents with a review date
    const allDocs = await DocxSpec.find({
      reviewDate: { $exists: true, $nin: [null, ''] }
    }).lean();
    
    // Filter for documents that are due for review
    const dueForReview: DocumentDueForReview[] = [];
    
    for (const doc of allDocs) {
      if (!doc.reviewDate) continue;
      
      if (checkReviewDue(doc.reviewDate, currentDate)) {
        const daysPastDue = calculateDaysPastDue(doc.reviewDate, currentDate);
        
        dueForReview.push({
          fileName: doc.fileName,
          filePath: doc.fileName, // We'll need to reconstruct the full path
          productCode: doc.productCode,
          productName: doc.productName,
          specificationNo: doc.specificationNo,
          versionNo: doc.versionNo,
          supersedesNo: doc.supersedesNo,
          effectiveDate: doc.effectiveDate,
          reviewDate: doc.reviewDate,
          mfcNo: doc.mfcNo,
          daysPastDue,
        });
      }
    }
    
    // Sort by days past due (most overdue first)
    dueForReview.sort((a, b) => b.daysPastDue - a.daysPastDue);
    
    return NextResponse.json({
      success: true,
      dueForReview,
      totalDue: dueForReview.length,
      checkedAt: currentDate.toISOString(),
    });
    
  } catch (error) {
    console.error('Error checking for due revisions:', error);
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
      dueForReview: [],
      totalDue: 0,
    }, { status: 500 });
  }
}
