/**
 * Revision Manager - Core logic for periodic document revisions
 * 
 * Handles:
 * - Review date detection and comparison
 * - Specification number increment
 * - Version number increment
 * - Supersedes number calculation
 * - Date calculations (effective & review)
 * - Revision history entry generation
 */

export interface RevisionUpdates {
  newSpecNo: string;
  newSupersedesNo: string;
  newVersion: string;
  newEffectiveDate: string;
  newReviewDate: string;
}

export interface RevisionHistoryEntry {
  srNo: number;
  revisionNo: number;
  year: number;
  specificationNo: string;
  productCode: string;
  natureOfChange: string;
}

export interface DocumentDueForReview {
  fileName: string;
  filePath: string;
  productCode?: string;
  productName?: string;
  specificationNo?: string;
  versionNo?: string;
  supersedesNo?: string;
  effectiveDate?: string;
  reviewDate: string;
  mfcNo?: string;
  daysPastDue: number;
}

/**
 * Parse a date string in DD/MM/YYYY or other common formats
 */
export function parseDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  
  // Try various formats
  const formats = [
    /(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/,  // DD-MM-YYYY or DD/MM/YYYY
    /(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/,  // YYYY-MM-DD
    /(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2})/,  // DD-MM-YY
  ];
  
  for (const format of formats) {
    const match = dateStr.match(format);
    if (match) {
      if (match[3].length === 4) {
        // DD-MM-YYYY format
        return new Date(parseInt(match[3]), parseInt(match[2]) - 1, parseInt(match[1]));
      } else if (match[1].length === 4) {
        // YYYY-MM-DD format
        return new Date(parseInt(match[1]), parseInt(match[2]) - 1, parseInt(match[3]));
      } else {
        // DD-MM-YY format
        const year = parseInt(match[3]) + (parseInt(match[3]) > 50 ? 1900 : 2000);
        return new Date(year, parseInt(match[2]) - 1, parseInt(match[1]));
      }
    }
  }
  
  // Try native Date parsing as fallback
  const parsed = new Date(dateStr);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Format a date to DD/MM/YYYY string
 */
export function formatDate(date: Date): string {
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Check if a document review is due
 * Returns true if today >= reviewDate
 */
export function checkReviewDue(reviewDateStr: string, currentDate: Date = new Date()): boolean {
  const reviewDate = parseDate(reviewDateStr);
  if (!reviewDate) return false;
  
  // Normalize to start of day for comparison
  const today = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate());
  const review = new Date(reviewDate.getFullYear(), reviewDate.getMonth(), reviewDate.getDate());
  
  return today >= review;
}

/**
 * Calculate how many days past due a review is
 * Returns 0 if not yet due, negative if not due yet
 */
export function calculateDaysPastDue(reviewDateStr: string, currentDate: Date = new Date()): number {
  const reviewDate = parseDate(reviewDateStr);
  if (!reviewDate) return 0;
  
  const today = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate());
  const review = new Date(reviewDate.getFullYear(), reviewDate.getMonth(), reviewDate.getDate());
  
  const diffMs = today.getTime() - review.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Calculate new specification number by incrementing the revision suffix
 * 
 * Examples:
 * - SPFIN236B1D-2 → SPFIN236B1D-3
 * - SPFIN236B1D → SPFIN236B1D-1 (first revision)
 */
export function calculateNewSpecificationNo(currentSpecNo: string): string {
  if (!currentSpecNo) return '';
  
  // Match pattern: base-number
  const match = currentSpecNo.match(/^(.+)-(\d+)$/);
  
  if (!match) {
    // No revision suffix, this is the first version, add -1
    return `${currentSpecNo}-1`;
  }
  
  const base = match[1];
  const currentRev = parseInt(match[2], 10);
  return `${base}-${currentRev + 1}`;
}

/**
 * Calculate new supersedes number
 * The new supersedes becomes the current specification number
 * 
 * Example:
 * - Current Spec: SPFIN236B1D-2, Current Supersedes: SPFIN236B1D-1
 * - New Supersedes: SPFIN236B1D-2 (the old current spec)
 */
export function calculateNewSupersedesNo(currentSpecNo: string): string {
  return currentSpecNo; // The current spec becomes the new supersedes
}

/**
 * Calculate new version number by incrementing the major version
 * 
 * Examples:
 * - 2.0 → 3.0
 * - 2 → 3
 * - 02 → 03
 */
export function calculateNewVersionNo(currentVersion: string): string {
  if (!currentVersion) return '1.0';
  
  // Handle format like "2.0"
  if (currentVersion.includes('.')) {
    const [major, minor] = currentVersion.split('.');
    const newMajor = parseInt(major, 10) + 1;
    return `${newMajor}.${minor || '0'}`;
  }
  
  // Handle format like "2" or "02"
  const version = parseInt(currentVersion, 10);
  if (isNaN(version)) return '1.0';
  
  const newVersion = version + 1;
  
  // Preserve leading zeros if present
  if (currentVersion.startsWith('0') && currentVersion.length > 1) {
    return newVersion.toString().padStart(currentVersion.length, '0');
  }
  
  return newVersion.toString();
}

/**
 * Calculate new effective and review dates
 * 
 * - Effective Date = today
 * - Review Date = today + reviewCycleYears
 */
export function calculateNewDates(
  currentDate: Date = new Date(), 
  reviewCycleYears: number = 2
): { effectiveDate: string; reviewDate: string } {
  const effectiveDate = new Date(currentDate);
  
  const reviewDate = new Date(currentDate);
  reviewDate.setFullYear(reviewDate.getFullYear() + reviewCycleYears);
  
  return {
    effectiveDate: formatDate(effectiveDate),
    reviewDate: formatDate(reviewDate),
  };
}

/**
 * Calculate all revision updates at once
 */
export function calculateRevisionUpdates(
  currentSpecNo: string,
  currentVersion: string,
  currentDate: Date = new Date(),
  reviewCycleYears: number = 2
): RevisionUpdates {
  const { effectiveDate, reviewDate } = calculateNewDates(currentDate, reviewCycleYears);
  
  return {
    newSpecNo: calculateNewSpecificationNo(currentSpecNo),
    newSupersedesNo: calculateNewSupersedesNo(currentSpecNo),
    newVersion: calculateNewVersionNo(currentVersion),
    newEffectiveDate: effectiveDate,
    newReviewDate: reviewDate,
  };
}

/**
 * Generate a new revision history entry
 */
export function generateRevisionHistoryEntry(
  lastSrNo: number,
  lastRevisionNo: number,
  specificationNo: string,
  productCode: string,
  natureOfChange: string = 'Periodic revision',
  year: number = new Date().getFullYear()
): RevisionHistoryEntry {
  return {
    srNo: lastSrNo + 1,
    revisionNo: lastRevisionNo + 1,
    year,
    specificationNo,
    productCode,
    natureOfChange,
  };
}

/**
 * Extract the revision number from a specification number
 * 
 * Example: SPFIN236B1D-2 → 2
 */
export function extractRevisionNumber(specNo: string): number {
  if (!specNo) return 0;
  
  const match = specNo.match(/-(\d+)$/);
  if (!match) return 0;
  
  return parseInt(match[1], 10);
}

/**
 * Extract the base specification (without revision suffix)
 * 
 * Example: SPFIN236B1D-2 → SPFIN236B1D
 */
export function extractBaseSpecNo(specNo: string): string {
  if (!specNo) return '';
  
  const match = specNo.match(/^(.+)-\d+$/);
  return match ? match[1] : specNo;
}

/**
 * Generate new file name for revised document
 * 
 * Pattern: {ProductName}_FP_{ProductCode}_Rev{N}.docx
 * 
 * Example: INNOLASH ED_FP_IN236B1H_Rev3.docx
 */
export function generateNewFileName(
  productName: string | undefined,
  productCode: string | undefined,
  newRevisionNo: number,
  extension: string = '.docx'
): string {
  const name = productName || 'DOCUMENT';
  const code = productCode || 'UNKNOWN';
  
  // Clean up product name (remove problematic characters)
  const cleanName = name.replace(/[<>:"/\\|?*]/g, '_').trim();
  
  return `${cleanName}_FP_${code}_Rev${newRevisionNo}${extension}`;
}

export default {
  parseDate,
  formatDate,
  checkReviewDue,
  calculateDaysPastDue,
  calculateNewSpecificationNo,
  calculateNewSupersedesNo,
  calculateNewVersionNo,
  calculateNewDates,
  calculateRevisionUpdates,
  generateRevisionHistoryEntry,
  extractRevisionNumber,
  extractBaseSpecNo,
  generateNewFileName,
};
