/**
 * DOCX Writer - Utility for modifying Word documents
 * 
 * Handles:
 * - Updating header fields in DOCX files
 * - Appending rows to revision history table
 * - Creating backups before modifications
 * - Saving documents with new names
 */

import * as fs from 'fs';
import * as path from 'path';
import JSZip from 'jszip';
import * as cheerio from 'cheerio';
import { RevisionHistoryEntry } from './revisionManager';

export interface HeaderUpdates {
  productCode?: string;
  productName?: string;
  mfcName?: string;
  specificationNo?: string;
  supersedesNo?: string;
  versionNo?: string;
  effectiveDate?: string;
  reviewDate?: string;
}

/**
 * Label mapping for finding fields in header tables
 * Keys are normalized (uppercase, only letters)
 */
const HEADER_LABEL_MAP: Record<string, keyof HeaderUpdates> = {
  'PRODUCTCODE': 'productCode',
  'PRODUCTNAME': 'productName',
  'MFCNAME': 'mfcName',
  'SPECIFICATIONNO': 'specificationNo',
  'SUPERSEDESNO': 'supersedesNo',
  'VERSIONNO': 'versionNo',
  'EFFECTIVEDATE': 'effectiveDate',
  'REVIEWDATE': 'reviewDate',
};

/**
 * Create a backup of the document before modification
 * Returns the path to the backup file
 */
export async function createBackup(docxPath: string): Promise<string> {
  if (!fs.existsSync(docxPath)) {
    throw new Error(`File not found: ${docxPath}`);
  }

  const dir = path.dirname(docxPath);
  const ext = path.extname(docxPath);
  const baseName = path.basename(docxPath, ext);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  
  const backupName = `${baseName}_backup_${timestamp}${ext}`;
  const backupPath = path.join(dir, 'backups', backupName);
  
  // Create backups directory if it doesn't exist
  const backupsDir = path.join(dir, 'backups');
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }
  
  // Copy the file
  fs.copyFileSync(docxPath, backupPath);
  
  return backupPath;
}

/**
 * Update header fields in a DOCX file
 * Modifies word/header1.xml and word/header2.xml
 */
export async function updateHeaderFields(
  docxPath: string, 
  updates: HeaderUpdates
): Promise<void> {
  if (!fs.existsSync(docxPath)) {
    throw new Error(`File not found: ${docxPath}`);
  }

  // Read the DOCX file as a ZIP
  const buffer = fs.readFileSync(docxPath);
  const zip = await JSZip.loadAsync(buffer);
  
  // Find and update all header files
  const headerFiles = Object.keys(zip.files).filter(f => 
    f.match(/^word\/header\d*\.xml$/)
  );
  
  for (const headerFile of headerFiles) {
    const content = await zip.file(headerFile)?.async('string');
    if (!content) continue;
    
    const updatedContent = updateXmlFields(content, updates);
    zip.file(headerFile, updatedContent);
  }
  
  // Write the modified ZIP back to disk
  const newBuffer = await zip.generateAsync({ 
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });
  
  fs.writeFileSync(docxPath, newBuffer);
}

/**
 * Update field values in XML content
 * Looks for table cells with labels and updates adjacent value cells
 */
function updateXmlFields(xmlContent: string, updates: HeaderUpdates): string {
  const $ = cheerio.load(xmlContent, { xmlMode: true });
  
  // Find all tables
  $('w\\:tbl').each((_, tbl) => {
    $(tbl).find('w\\:tr').each((_, rowElem) => {
      const row = $(rowElem);
      const cells = row.find('w\\:tc');
      
      if (cells.length < 2) return;
      
      // Check each cell for a known label
      for (let i = 0; i < cells.length - 1; i++) {
        const labelCell = cells[i];
        const valueCell = cells[i + 1];
        
        // Extract text from label cell
        const labelText = $(labelCell).find('w\\:t').map((_, t) => $(t).text()).get().join('');
        const cleanLabel = labelText.toUpperCase().replace(/[^A-Z]/g, '');
        
        const fieldKey = HEADER_LABEL_MAP[cleanLabel];
        if (fieldKey && updates[fieldKey]) {
          // Update the value in the next cell
          updateCellValue($, valueCell, updates[fieldKey]!);
        }
      }
    });
  });
  
  return $.xml();
}

/**
 * Update the text value in a cell while preserving formatting
 */
function updateCellValue($: cheerio.CheerioAPI, cell: any, newValue: string): void {
  const textNodes = $(cell).find('w\\:t');
  
  if (textNodes.length === 0) return;
  
  // If there's only one text node, update it directly
  if (textNodes.length === 1) {
    $(textNodes[0]).text(newValue);
    return;
  }
  
  // If there are multiple text nodes (split text), 
  // put all content in the first one and clear the rest
  $(textNodes[0]).text(newValue);
  for (let i = 1; i < textNodes.length; i++) {
    $(textNodes[i]).text('');
  }
}

/**
 * Append a new row to the revision history table in the document body
 */
export async function appendRevisionHistoryRow(
  docxPath: string,
  entry: RevisionHistoryEntry
): Promise<void> {
  if (!fs.existsSync(docxPath)) {
    throw new Error(`File not found: ${docxPath}`);
  }

  // Read the DOCX file as a ZIP
  const buffer = fs.readFileSync(docxPath);
  const zip = await JSZip.loadAsync(buffer);
  
  // Get the main document content
  const documentXml = await zip.file('word/document.xml')?.async('string');
  if (!documentXml) {
    throw new Error('Could not read document.xml from DOCX');
  }
  
  const $ = cheerio.load(documentXml, { xmlMode: true });
  
  // Find the revision history table
  // Look for a table that has headers like "Sr No", "Revision", "Date" or "Year"
  let revisionTable: cheerio.Cheerio<any> | null = null;
  
  $('w\\:tbl').each((_, tbl) => {
    const tableText = $(tbl).text().toLowerCase();
    if (
      (tableText.includes('sr') || tableText.includes('serial')) &&
      tableText.includes('revision') &&
      (tableText.includes('date') || tableText.includes('year'))
    ) {
      revisionTable = $(tbl);
      return false; // Break the loop
    }
  });
  
  if (!revisionTable) {
    console.warn('Revision history table not found in document');
    return;
  }
  
  // Get the last row to use as a template for formatting
  const rows = (revisionTable as cheerio.Cheerio<any>).find('w\\:tr');
  const lastRow = rows.last();
  
  if (lastRow.length === 0) {
    console.warn('No rows found in revision history table');
    return;
  }
  
  // Clone the last row and update its values
  const newRowXml = createNewRevisionRow($, lastRow, entry);
  
  // Append the new row to the table
  lastRow.after(newRowXml);
  
  // Write the modified content back
  zip.file('word/document.xml', $.xml());
  
  const newBuffer = await zip.generateAsync({ 
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });
  
  fs.writeFileSync(docxPath, newBuffer);
}

/**
 * Create a new revision row based on the template row
 */
function createNewRevisionRow(
  $: cheerio.CheerioAPI, 
  templateRow: cheerio.Cheerio<any>,
  entry: RevisionHistoryEntry
): string {
  // Clone the row
  const newRow = templateRow.clone();
  
  // Get all cells in the new row
  const cells = newRow.find('w\\:tc');
  
  // Expected column order: Sr No, Revision No, Year, Specification No, Product Code, Nature of Change
  const values = [
    entry.srNo.toString(),
    entry.revisionNo.toString(),
    entry.year.toString(),
    entry.specificationNo,
    entry.productCode,
    entry.natureOfChange
  ];
  
  cells.each((i, cell) => {
    if (i < values.length) {
      const textNodes = $(cell).find('w\\:t');
      if (textNodes.length > 0) {
        $(textNodes[0]).text(values[i]);
        // Clear any additional text nodes
        for (let j = 1; j < textNodes.length; j++) {
          $(textNodes[j]).text('');
        }
      }
    }
  });
  
  return $.html(newRow);
}

/**
 * Save the document with a new name (for controlled revision)
 * Returns the path to the new file
 */
export async function saveAsNewRevision(
  docxPath: string,
  newFileName: string,
  targetDir?: string
): Promise<string> {
  if (!fs.existsSync(docxPath)) {
    throw new Error(`File not found: ${docxPath}`);
  }

  const dir = targetDir || path.dirname(docxPath);
  const newFilePath = path.join(dir, newFileName);
  
  // Copy the file to the new location
  fs.copyFileSync(docxPath, newFilePath);
  
  return newFilePath;
}

/**
 * Process a complete periodic revision on a document
 * 
 * 1. Create backup
 * 2. Update header fields
 * 3. Append revision history row
 * 4. Save with new name
 * 
 * Returns paths to backup and new file
 */
export async function processPeriodicRevision(
  docxPath: string,
  headerUpdates: HeaderUpdates,
  revisionEntry: RevisionHistoryEntry,
  newFileName: string
): Promise<{ backupPath: string; newFilePath: string }> {
  // Step 1: Create backup
  const backupPath = await createBackup(docxPath);
  
  try {
    // Step 2: Update header fields
    await updateHeaderFields(docxPath, headerUpdates);
    
    // Step 3: Append revision history row
    await appendRevisionHistoryRow(docxPath, revisionEntry);
    
    // Step 4: Save with new name
    const newFilePath = await saveAsNewRevision(docxPath, newFileName);
    
    return { backupPath, newFilePath };
  } catch (error) {
    // If anything fails, we still have the backup
    console.error('Error during revision processing:', error);
    throw error;
  }
}

export default {
  createBackup,
  updateHeaderFields,
  appendRevisionHistoryRow,
  saveAsNewRevision,
  processPeriodicRevision,
};
