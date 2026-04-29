import { NextResponse } from 'next/server';
import { validateDocxFile, saveValidationResult } from '@/lib/validationEngine';
import { listDocxFiles, getFilePath } from '@/lib/docxParser';
import path from 'path';

const FILES_DIRECTORY = process.env.FILES_DIRECTORY || './files';

export async function POST() {
  try {
    const filesDir = path.resolve(process.cwd(), FILES_DIRECTORY);
    const files = listDocxFiles(filesDir);

    if (files.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No DOCX files found in directory',
        results: []
      });
    }

    const results = [];
    const errors = [];

    for (const fileName of files) {
      try {
        const filePath = getFilePath(filesDir, fileName);
        const result = await validateDocxFile(filePath, fileName);
        await saveValidationResult(result, filePath);
        
        results.push({
          fileName,
          isCompliant: result.isCompliant,
          complianceScore: result.complianceScore,
          validFieldsCount: result.validFields.length,
          mismatchesCount: result.mismatches.length,
          invalidFieldsCount: result.invalidFields.length,
          productCode: result.extractedData.productCode,
          batchStatus: result.batchAvailability.status
        });
      } catch (error) {
        errors.push({
          fileName,
          error: error instanceof Error ? error.message : 'Validation failed'
        });
      }
    }

    // Calculate summary statistics
    const totalFiles = results.length + errors.length;
    const compliantFiles = results.filter(r => r.isCompliant).length;
    const averageScore = results.length > 0 
      ? Math.round(results.reduce((sum, r) => sum + r.complianceScore, 0) / results.length)
      : 0;

    return NextResponse.json({
      success: true,
      summary: {
        totalFiles,
        processedFiles: results.length,
        errorFiles: errors.length,
        compliantFiles,
        nonCompliantFiles: results.length - compliantFiles,
        averageComplianceScore: averageScore
      },
      results: results.sort((a, b) => a.complianceScore - b.complianceScore),
      errors
    });
  } catch (error) {
    console.error('Batch validation error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Batch validation failed' 
      },
      { status: 500 }
    );
  }
}
