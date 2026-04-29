'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';

interface DocxRecord {
  _id: string;
  mfcName?: string;
  mfcNo?: string;
  productCode?: string;
  productName?: string;
  specificationNo?: string;
  reference?: string;
  versionNo?: string;
  supersedesNo?: string;
  effectiveDate?: string;
  reviewDate?: string;
  department?: string;
  pageNo?: string;
  genericName?: string;
  fileName: string;
  parsedAt: string;
}

interface ApiResponse {
  success: boolean;
  totalRecords: number;
  records: DocxRecord[];
  error?: string;
}

interface ImportResult {
  success: boolean;
  totalFiles: number;
  imported: number;
  skipped: number;
  errors: number;
  errorDetails: string[];
}

interface MissingEntry {
  masterCardNo: string;
  productCode: string;
  productName: string;
  specification: string;
  revisionNo: string;
  missingMfc: boolean;
  missingProductCode: boolean;
}

interface ComparisonResult {
  success: boolean;
  summary: {
    totalInFormulaMaster: number;
    totalInDocxSpecs: number;
    uniqueProductCodesInFormula: number;
    uniqueMfcsInFormula: number;
    uniqueProductCodesInDocx: number;
    uniqueMfcsInDocx: number;
    foundInDocx: number;
    missingBoth: number;
    missingMfcOnly: number;
    missingProductCodeOnly: number;
    missingProductCodesCount: number;
    missingMfcsCount: number;
  };
  missingBoth: MissingEntry[];
  missingMfcOnly: MissingEntry[];
  missingProductCodeOnly: MissingEntry[];
  foundInDocx: MissingEntry[];
  missingProductCodes: string[];
  missingMfcs: string[];
}

// Periodic Revision Types
interface DocumentDueForReview {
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

interface RevisionUpdates {
  oldSpecNo: string;
  newSpecNo: string;
  oldVersion: string;
  newVersion: string;
  oldSupersedesNo: string;
  newSupersedesNo: string;
  oldEffectiveDate: string;
  newEffectiveDate: string;
  oldReviewDate: string;
  newReviewDate: string;
}

interface RevisionLog {
  _id: string;
  fileName: string;
  productCode: string;
  productName?: string;
  previousSpecNo: string;
  newSpecNo: string;
  previousVersion: string;
  newVersion: string;
  revisedBy: string;
  revisedAt: string;
  reason: string;
  status: string;
}

type RevisionTabType = 'due' | 'logs';
type DueSortField = 'fileName' | 'productCode' | 'specificationNo' | 'reviewDate' | 'daysPastDue';
type LogSortField = 'revisedAt' | 'fileName' | 'productCode' | 'previousSpecNo' | 'newSpecNo' | 'revisedBy';

type StatusFilter = 'all' | 'ok' | 'overdue' | 'error' | 'with-product-code' | 'with-mfc-no' | 'with-spec-no';
type SortField = keyof DocxRecord | '_daysOverdue' | '_status';

// Dashboard capsule types
interface MfcCapsule {
  mfcNo: string;
  productCode: string;        // formula internal product code
  pmProductCode: string;      // PM productCode = batches itemCode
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
}

interface DashboardSection {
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
  docxSpecFound: number;
  docxSpecMissing: number;
  docxSpecError: number;
  docxSpecNearExpiry: number;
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
  mfcs: MfcCapsule[];
}

interface StoredValidationResultRow {
  id: string;
  fileName: string;
  validatedAt: string;
  isCompliant: boolean;
  complianceScore: number;
  extractedData: unknown;
  validFieldsCount: number;
  mismatchesCount: number;
  invalidFieldsCount: number;
  batchStatus?: string;
  newSpecificationCreated?: boolean;
  autoGeneratedValues?: unknown;
}

interface BatchReconciliation {
  totalBatches: number;
  mfc3PlusBatches: number;
  mfc3PlusMfcs: number;
  mfc1to2Batches: number;
  mfc1to2Mfcs: number;
  noBatchBatches: number;
  noBatchMfcs: number;
  specialBatches: number;
  specialMfcs: number;
  attributedBatches: number;
}

interface DashboardData {
  success: boolean;
  manufactured: DashboardSection;
  nonManufactured: DashboardSection;
  special: DashboardSection;
  reconciliation: BatchReconciliation;
}

export default function DocxDataPage() {
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc' | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [comparing, setComparing] = useState(false);
  const [comparisonResult, setComparisonResult] = useState<ComparisonResult | null>(null);
  const [showComparison, setShowComparison] = useState(false);
  const [revisionsDue, setRevisionsDue] = useState(0);
  const [totalProductsCount, setTotalProductsCount] = useState<number | null>(null);
  const [manufacturedCount, setManufacturedCount] = useState<number | null>(null);
  const [nonManufacturedCount, setNonManufacturedCount] = useState<number | null>(null);

  // Periodic Revision State
  const [showRevisionSection, setShowRevisionSection] = useState(false);
  const [revisionTab, setRevisionTab] = useState<RevisionTabType>('due');
  const [dueDocuments, setDueDocuments] = useState<DocumentDueForReview[]>([]);
  const [revisionLogs, setRevisionLogs] = useState<RevisionLog[]>([]);
  const [revisionLoading, setRevisionLoading] = useState(false);
  const [revisionSearchTerm, setRevisionSearchTerm] = useState('');
  const [selectedDocs, setSelectedDocs] = useState<Set<string>>(new Set());
  const [selectedDoc, setSelectedDoc] = useState<DocumentDueForReview | null>(null);
  const [showRevisionModal, setShowRevisionModal] = useState(false);
  const [approverName, setApproverName] = useState('');
  const [processing, setProcessing] = useState(false);
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [processResult, setProcessResult] = useState<{
    success: boolean;
    updates?: RevisionUpdates;
    newFileName?: string;
    error?: string;
  } | null>(null);
  const [dueSortField, setDueSortField] = useState<DueSortField>('daysPastDue');
  const [dueSortDir, setDueSortDir] = useState<'asc' | 'desc'>('desc');
  const [logSortField, setLogSortField] = useState<LogSortField>('revisedAt');
  const [logSortDir, setLogSortDir] = useState<'asc' | 'desc'>('desc');

  // Capsule dashboard state
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [detailModal, setDetailModal] = useState<{ title: string; section: DashboardSection; filterKey?: string } | null>(null);

  const revisionSectionRef = useRef<HTMLDivElement | null>(null);

  // Stored results table (backend)
  const [showStoredResults, setShowStoredResults] = useState(false);
  const [storedResultsLoading, setStoredResultsLoading] = useState(false);
  const [storedResults, setStoredResults] = useState<StoredValidationResultRow[]>([]);
  const [storedResultsError, setStoredResultsError] = useState<string | null>(null);
  const [storedJsonModal, setStoredJsonModal] = useState<{ title: string; json: unknown } | null>(null);

  // Legacy DOCX data table UI (as per original dashboard screenshot)
  const [showLegacyDocxTable, setShowLegacyDocxTable] = useState(false);

  useEffect(() => {
    loadData();
    checkRevisionsDue();
    loadManufacturedStats();
    loadDashboard();
  }, []);

  const loadStoredResults = async () => {
    setStoredResultsLoading(true);
    setStoredResultsError(null);
    try {
      const res = await fetch('/api/results');
      const json = await res.json();
      if (!json?.success) {
        setStoredResultsError(json?.error || 'Failed to load stored results');
        return;
      }
      setStoredResults(Array.isArray(json.results) ? json.results : []);
    } catch (err) {
      setStoredResultsError(err instanceof Error ? err.message : 'Failed to load stored results');
    } finally {
      setStoredResultsLoading(false);
    }
  };

  const loadDashboard = async () => {
    setDashboardLoading(true);
    try {
      const res = await fetch('/api/mfc-dashboard');
      const result = await res.json();
      if (result.success) setDashboard(result);
    } catch (err) {
      console.error('Failed to load dashboard:', err);
    } finally {
      setDashboardLoading(false);
    }
  };

  // Check for documents due for periodic revision
  const checkRevisionsDue = async () => {
    try {
      const response = await fetch('/api/revision-check');
      const result = await response.json();
      if (result.success) {
        setRevisionsDue(result.totalDue);
        setDueDocuments(result.dueForReview || []);
      }
    } catch (err) {
      console.error('Failed to check revisions due:', err);
    }
  };

  const loadManufacturedStats = async () => {
    try {
      const res = await fetch('/api/product-master/manufactured-stats');
      const result = await res.json();
      if (result.success) {
        setTotalProductsCount(result.totalProducts);
        setManufacturedCount(result.manufacturedCount);
        setNonManufacturedCount(result.nonManufacturedCount);
      }
    } catch (err) {
      console.error('Failed to load manufactured stats:', err);
    }
  };

  // Load revision logs
  const loadRevisionLogs = async () => {
    setRevisionLoading(true);
    try {
      const response = await fetch('/api/revision-process?limit=100');
      const result = await response.json();
      if (result.success) {
        setRevisionLogs(result.logs || []);
      }
    } catch (err) {
      console.error('Failed to load revision logs:', err);
    } finally {
      setRevisionLoading(false);
    }
  };

  // Handle opening revision section
  const handleOpenRevisionSection = () => {
    setShowRevisionSection(true);
    if (revisionTab === 'logs' && revisionLogs.length === 0) {
      loadRevisionLogs();
    }
  };

  // Handle revision tab change
  const handleRevisionTabChange = (tab: RevisionTabType) => {
    setRevisionTab(tab);
    if (tab === 'logs' && revisionLogs.length === 0) {
      loadRevisionLogs();
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/docx-import');
      const result = await response.json();
      
      if (result.success) {
        setData(result);
      } else {
        setError(result.error || 'Failed to load data');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    if (!confirm('This will parse all DOCX files and import them to the database. Continue?')) {
      return;
    }
    
    console.log('Starting DOCX import process...');
    setImporting(true);
    setImportResult(null);
    setError(null);
    
    try {
      // Add artificial delay to show starting state if needed or show immediate feedback
      console.log('Sending import request to API...');
      const response = await fetch('/api/docx-import', { method: 'POST' });
      
      console.log('Response received, parsing JSON...');
      const result = await response.json();
      
      console.log('Import result:', result);
      
      if (result.success) {
        setImportResult(result);
        console.log(`Successfully imported ${result.imported} files. Skipped ${result.skipped} duplicates.`);
        // Refresh data after import
        await loadData();
      } else {
        console.error('Import failed:', result.error);
        setError(result.error || 'Import failed');
      }
    } catch (err) {
      console.error('Import error:', err);
      setError(err instanceof Error ? err.message : 'Import error');
    } finally {
      setImporting(false);
      console.log('Import process finished.');
    }
  };

  const handleCompare = async () => {
    setComparing(true);
    setComparisonResult(null);
    setError(null);
    
    try {
      const response = await fetch('/api/docx-compare');
      const result = await response.json();
      
      if (result.success) {
        setComparisonResult(result);
        setShowComparison(true);
      } else {
        setError(result.error || 'Comparison failed');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison error');
    } finally {
      setComparing(false);
    }
  };

  // Helper function to parse date strings in DD/MM/YYYY format
  const parseDate = (dateStr?: string): Date | null => {
    if (!dateStr) return null;
    const match = dateStr.match(/(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
    if (match) {
      const day = parseInt(match[1], 10);
      const month = parseInt(match[2], 10) - 1;
      const year = parseInt(match[3], 10);
      return new Date(year, month, day);
    }
    const parsed = new Date(dateStr);
    return isNaN(parsed.getTime()) ? null : parsed;
  };

  const getDaysOverdue = (reviewDate?: string): number => {
    if (!reviewDate) return 0;
    const review = parseDate(reviewDate);
    if (!review) return 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    review.setHours(0, 0, 0, 0);
    const diffMs = today.getTime() - review.getTime();
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
  };

  const isOverdue = (reviewDate?: string): boolean => {
    return getDaysOverdue(reviewDate) > 0;
  };

  const isValidPageNo = (pageNo?: string): boolean => {
    if (!pageNo) return true;
    return pageNo.toLowerCase().startsWith('page');
  };

  const hasRecordError = (r: DocxRecord): boolean => {
    return !r.effectiveDate || !r.reviewDate || !isValidPageNo(r.pageNo) || isOverdue(r.reviewDate);
  };

  const getErrorTypes = (r: DocxRecord): string[] => {
    const errors: string[] = [];
    if (!r.effectiveDate) errors.push('Missing Effective Date');
    if (!r.reviewDate) errors.push('Missing Review Date');
    if (!isValidPageNo(r.pageNo)) errors.push('Invalid Page No Format');
    if (isOverdue(r.reviewDate)) errors.push(`Overdue by ${getDaysOverdue(r.reviewDate)} days`);
    return errors;
  };

  const handleSort = (field: SortField) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else if (sortDir === 'desc') {
      setSortField(null);
      setSortDir(null);
    }
  };

  const getFilteredAndSortedData = () => {
    if (!data) return [];

    let records = [...data.records];

    // Filter by search term
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      records = records.filter(r =>
        r.fileName?.toLowerCase().includes(term) ||
        r.productCode?.toLowerCase().includes(term) ||
        r.mfcNo?.toLowerCase().includes(term) ||
        r.productName?.toLowerCase().includes(term) ||
        r.specificationNo?.toLowerCase().includes(term)
      );
    }

    // Filter by status
    if (statusFilter === 'ok') {
      records = records.filter(r => !hasRecordError(r));
    } else if (statusFilter === 'overdue') {
      records = records.filter(r => isOverdue(r.reviewDate));
    } else if (statusFilter === 'error') {
      records = records.filter(r => hasRecordError(r) && !isOverdue(r.reviewDate));
    } else if (statusFilter === 'with-product-code') {
      records = records.filter(r => !!r.productCode);
    } else if (statusFilter === 'with-mfc-no') {
      records = records.filter(r => !!r.mfcNo);
    } else if (statusFilter === 'with-spec-no') {
      records = records.filter(r => !!r.specificationNo);
    }

    // Sort by selected field (skip when in default/null state)
    if (sortField && sortDir) {
      records.sort((a, b) => {
        let aNum: number;
        let bNum: number;

        if (sortField === '_daysOverdue') {
          aNum = getDaysOverdue(a.reviewDate);
          bNum = getDaysOverdue(b.reviewDate);
          return sortDir === 'asc' ? aNum - bNum : bNum - aNum;
        }

        if (sortField === '_status') {
          const rank = (r: DocxRecord) => isOverdue(r.reviewDate) ? 2 : hasRecordError(r) ? 1 : 0;
          return sortDir === 'asc' ? rank(a) - rank(b) : rank(b) - rank(a);
        }

        if (sortField === 'reviewDate' || sortField === 'effectiveDate') {
          const aDate = parseDate(a[sortField]);
          const bDate = parseDate(b[sortField]);
          aNum = aDate ? aDate.getTime() : 0;
          bNum = bDate ? bDate.getTime() : 0;
          return sortDir === 'asc' ? aNum - bNum : bNum - aNum;
        }

        const aVal = (a as unknown as Record<string, string>)[sortField as string] ?? '';
        const bVal = (b as unknown as Record<string, string>)[sortField as string] ?? '';
        const cmp = String(aVal).localeCompare(String(bVal));
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }

    return records;
  };

  // Revision modal handlers
  const openRevisionModal = (doc: DocumentDueForReview) => {
    setSelectedDoc(doc);
    setShowRevisionModal(true);
    setProcessResult(null);
    setApproverName('');
  };

  const closeRevisionModal = () => {
    setShowRevisionModal(false);
    setSelectedDoc(null);
    setProcessResult(null);
  };

  // Process single revision
  const handleProceedRevision = async () => {
    if (!selectedDoc || !approverName.trim()) {
      alert('Please enter approver name');
      return;
    }
    
    setProcessing(true);
    try {
      const response = await fetch('/api/revision-process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: selectedDoc.fileName,
          approver: approverName.trim(),
          reason: 'Periodic revision',
        }),
      });
      
      const data = await response.json();
      
      setProcessResult({
        success: data.success,
        updates: data.updates,
        newFileName: data.newFileName,
        error: data.error,
      });
      
      if (data.success) {
        checkRevisionsDue();
      }
    } catch (err) {
      setProcessResult({
        success: false,
        error: 'Failed to process revision',
      });
      console.error(err);
    } finally {
      setProcessing(false);
    }
  };

  // Bulk revision handler
  const handleReviseAll = async () => {
    if (selectedDocs.size === 0) {
      alert('Please select at least one document to revise');
      return;
    }

    const approver = prompt('Enter approver name for bulk revision:');
    if (!approver || !approver.trim()) {
      return;
    }

    setBulkProcessing(true);
    let successCount = 0;
    let failCount = 0;

    for (const fileName of selectedDocs) {
      try {
        const response = await fetch('/api/revision-process', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName,
            approver: approver.trim(),
            reason: 'Bulk periodic revision',
          }),
        });

        const data = await response.json();
        if (data.success) {
          successCount++;
        } else {
          failCount++;
        }
      } catch (err) {
        failCount++;
        console.error(`Failed to revise ${fileName}:`, err);
      }
    }

    setBulkProcessing(false);
    setSelectedDocs(new Set());
    alert(`Bulk revision complete!\nSuccess: ${successCount}\nFailed: ${failCount}`);
    checkRevisionsDue();
  };

  // Selection handlers
  const toggleDocSelection = (fileName: string) => {
    const newSelected = new Set(selectedDocs);
    if (newSelected.has(fileName)) {
      newSelected.delete(fileName);
    } else {
      newSelected.add(fileName);
    }
    setSelectedDocs(newSelected);
  };

  const toggleSelectAll = () => {
    if (selectedDocs.size === filteredDueDocuments.length) {
      setSelectedDocs(new Set());
    } else {
      setSelectedDocs(new Set(filteredDueDocuments.map(d => d.fileName)));
    }
  };

  // Sorting handlers
  const handleDueSort = (field: DueSortField) => {
    if (dueSortField === field) {
      setDueSortDir(dueSortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setDueSortField(field);
      setDueSortDir('asc');
    }
  };

  const handleLogSort = (field: LogSortField) => {
    if (logSortField === field) {
      setLogSortDir(logSortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setLogSortField(field);
      setLogSortDir('asc');
    }
  };

  // Calculate preview updates
  const getPreviewUpdates = (doc: DocumentDueForReview): RevisionUpdates => {
    const currentSpecNo = doc.specificationNo || '';
    const currentVersion = doc.versionNo || '1.0';
    
    const specMatch = currentSpecNo.match(/^(.+)-(\d+)$/);
    const newSpecNo = specMatch 
      ? `${specMatch[1]}-${parseInt(specMatch[2]) + 1}`
      : `${currentSpecNo}-1`;
    
    const versionMatch = currentVersion.match(/^(\d+)/);
    const newVersion = versionMatch 
      ? `${parseInt(versionMatch[1]) + 1}.0`
      : '2.0';
    
    const today = new Date();
    const reviewDate = new Date(today);
    reviewDate.setFullYear(reviewDate.getFullYear() + 2);
    
    const formatDate = (d: Date) => {
      const day = d.getDate().toString().padStart(2, '0');
      const month = (d.getMonth() + 1).toString().padStart(2, '0');
      return `${day}/${month}/${d.getFullYear()}`;
    };
    
    return {
      oldSpecNo: currentSpecNo,
      newSpecNo,
      oldVersion: currentVersion,
      newVersion,
      oldSupersedesNo: doc.supersedesNo || '',
      newSupersedesNo: currentSpecNo,
      oldEffectiveDate: doc.effectiveDate || '',
      newEffectiveDate: formatDate(today),
      oldReviewDate: doc.reviewDate,
      newReviewDate: formatDate(reviewDate),
    };
  };

  // Filter and sort due documents
  const filteredDueDocuments = dueDocuments.filter(doc => {
    if (!revisionSearchTerm) return true;
    const term = revisionSearchTerm.toLowerCase();
    return (
      doc.fileName?.toLowerCase().includes(term) ||
      doc.productCode?.toLowerCase().includes(term) ||
      doc.productName?.toLowerCase().includes(term) ||
      doc.specificationNo?.toLowerCase().includes(term)
    );
  });

  const sortedDueDocuments = [...filteredDueDocuments].sort((a, b) => {
    let aVal: string | number = a[dueSortField] as string | number || '';
    let bVal: string | number = b[dueSortField] as string | number || '';

    if (dueSortField === 'daysPastDue') {
      aVal = Number(aVal) || 0;
      bVal = Number(bVal) || 0;
      return dueSortDir === 'asc' ? aVal - bVal : bVal - aVal;
    }

    if (dueSortField === 'reviewDate') {
      const aDate = new Date(aVal || 0).getTime();
      const bDate = new Date(bVal || 0).getTime();
      return dueSortDir === 'asc' ? aDate - bDate : bDate - aDate;
    }

    const cmp = String(aVal).localeCompare(String(bVal));
    return dueSortDir === 'asc' ? cmp : -cmp;
  });

  // Filter and sort revision logs
  const filteredRevisionLogs = revisionLogs.filter(log => {
    if (!revisionSearchTerm) return true;
    const term = revisionSearchTerm.toLowerCase();
    return (
      log.fileName?.toLowerCase().includes(term) ||
      log.productCode?.toLowerCase().includes(term) ||
      log.productName?.toLowerCase().includes(term) ||
      log.previousSpecNo?.toLowerCase().includes(term) ||
      log.newSpecNo?.toLowerCase().includes(term) ||
      log.revisedBy?.toLowerCase().includes(term)
    );
  });

  const sortedRevisionLogs = [...filteredRevisionLogs].sort((a, b) => {
    const aVal = a[logSortField] || '';
    const bVal = b[logSortField] || '';

    if (logSortField === 'revisedAt') {
      const aDate = new Date(aVal || 0).getTime();
      const bDate = new Date(bVal || 0).getTime();
      return logSortDir === 'asc' ? aDate - bDate : bDate - aDate;
    }

    const cmp = String(aVal).localeCompare(String(bVal));
    return logSortDir === 'asc' ? cmp : -cmp;
  });

  const filteredRecords = getFilteredAndSortedData();

  const stats = data ? {
    total: data.records.length,
    withProductCode: data.records.filter(r => r.productCode).length,
    withMfcNo: data.records.filter(r => r.mfcNo).length,
    withSpecNo: data.records.filter(r => r.specificationNo).length,
    withDateErrors: data.records.filter(r => hasRecordError(r)).length,
    overdue: data.records.filter(r => isOverdue(r.reviewDate)).length,
  } : null;

  const statusCounts = data ? {
    all: data.records.length,
    ok: data.records.filter(r => !hasRecordError(r)).length,
    overdue: data.records.filter(r => isOverdue(r.reviewDate)).length,
    error: data.records.filter(r => hasRecordError(r) && !isOverdue(r.reviewDate)).length,
  } : null;

  // Export errors to CSV
  const exportErrorsToCSV = () => {
    if (!data) return;
    
    const errorRecords = data.records.filter(r => hasRecordError(r));
    
    if (errorRecords.length === 0) {
      alert('No error records to export!');
      return;
    }
    
    // CSV Headers
    const headers = [
      'File Name',
      'Product Code',
      'MFC No',
      'Specification No',
      'Product Name',
      'Effective Date',
      'Review Date',
      'Days Overdue',
      'Page No',
      'Department',
      'Version',
      'Error Type'
    ];
    
    // CSV Rows
    const rows = errorRecords.map(r => {
      const daysOver = getDaysOverdue(r.reviewDate);
      return [
        r.fileName || '',
        r.productCode || '',
        r.mfcNo || '',
        r.specificationNo || '',
        r.productName || '',
        r.effectiveDate || 'MISSING',
        r.reviewDate || 'MISSING',
        daysOver > 0 ? daysOver.toString() : '',
        r.pageNo || '',
        r.department || '',
        r.versionNo || '',
        getErrorTypes(r).join('; ')
      ].map(field => `"${String(field).replace(/"/g, '""')}"`).join(',');
    });
    
    const csvContent = [headers.join(','), ...rows].join('\n');
    
    // Create and download file
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `docx_errors_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: '#f3f4f6',
      padding: '2rem',
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    }}>
      <div style={{ maxWidth: '1600px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '2rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}>
          <div>
            <Link href="/" style={{
              color: '#6366f1',
              textDecoration: 'none',
              fontSize: '0.875rem',
              marginBottom: '0.5rem',
              display: 'block',
              fontWeight: '500',
            }}>
              ← Back to Dashboard
            </Link>
            <h1 style={{
              color: '#1e1b4b',
              fontSize: '2rem',
              fontWeight: '700',
              margin: 0,
            }}>
              DOCX Specifications Database
            </h1>
            <p style={{ color: '#6b7280', marginTop: '0.5rem' }}>
              Extracted DOCX header data stored in MongoDB
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.75rem' }}>
            {/* Summary badges — top-right */}
            {(totalProductsCount !== null || manufacturedCount !== null || nonManufacturedCount !== null) && (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: '0.5rem',
                  background: '#ede9fe',
                  border: '1px solid #c4b5fd',
                  borderRadius: '0.5rem', padding: '0.45rem 0.8rem',
                }}>
                  <span style={{
                    width: '24px', height: '24px',
                    background: '#ddd6fe',
                    borderRadius: '0.3rem',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.75rem',
                  }}>📦</span>
                  <div>
                    <div style={{ color: '#6d28d9', fontSize: '0.6rem', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.06em', lineHeight: 1 }}>Total</div>
                    <div style={{ color: '#4c1d95', fontSize: '1.15rem', fontWeight: '700', lineHeight: 1.1 }}>{totalProductsCount ?? '—'}</div>
                  </div>
                </div>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: '0.5rem',
                  background: '#d1fae5',
                  border: '1px solid #6ee7b7',
                  borderRadius: '0.5rem', padding: '0.45rem 0.8rem',
                }}>
                  <span style={{
                    width: '24px', height: '24px',
                    background: '#a7f3d0',
                    borderRadius: '0.3rem',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.75rem',
                  }}>✅</span>
                  <div>
                    <div style={{ color: '#065f46', fontSize: '0.6rem', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.06em', lineHeight: 1 }}>Manufactured</div>
                    <div style={{ color: '#064e3b', fontSize: '1.15rem', fontWeight: '700', lineHeight: 1.1 }}>{manufacturedCount ?? '—'}</div>
                  </div>
                </div>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: '0.5rem',
                  background: '#fef3c7',
                  border: '1px solid #fcd34d',
                  borderRadius: '0.5rem', padding: '0.45rem 0.8rem',
                }}>
                  <span style={{
                    width: '24px', height: '24px',
                    background: '#fde68a',
                    borderRadius: '0.3rem',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.75rem',
                  }}>⚠️</span>
                  <div>
                    <div style={{ color: '#92400e', fontSize: '0.6rem', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.06em', lineHeight: 1 }}>Non-Manufactured</div>
                    <div style={{ color: '#78350f', fontSize: '1.15rem', fontWeight: '700', lineHeight: 1.1 }}>{nonManufacturedCount ?? '—'}</div>
                  </div>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              onClick={handleImport}
              disabled={importing}
              style={{
                padding: '0.75rem 1.5rem',
                background: importing ? '#9ca3af' : '#10b981',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: importing ? 'not-allowed' : 'pointer',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              {importing ? (
                <>
                  <span style={{
                    width: '16px',
                    height: '16px',
                    border: '2px solid rgba(255,255,255,0.3)',
                    borderTopColor: 'white',
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite',
                  }} />
                  Importing...
                </>
              ) : (
                <>📥 Import from DOCX Files</>
              )}
            </button>
            <button
              onClick={loadData}
              disabled={loading || importing}
              style={{
                padding: '0.75rem 1.5rem',
                background: loading ? '#9ca3af' : '#6366f1',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: loading ? 'not-allowed' : 'pointer',
                fontWeight: '600',
              }}
            >
              🔄 Refresh
            </button>
            <button
              onClick={() => {
                handleOpenRevisionSection();
                setTimeout(() => {
                  revisionSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 0);
              }}
              disabled={false}
              style={{
                padding: '0.75rem 1.5rem',
                background: '#7c3aed',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: 'pointer',
                fontWeight: '600',
              }}
            >
              📝 Manage Revisions
            </button>
            <button
              onClick={() => setShowLegacyDocxTable(true)}
              style={{
                padding: '0.75rem 1.5rem',
                background: '#111827',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: 'pointer',
                fontWeight: '600',
              }}
            >
              📊 View DOCX Data Table
            </button>
            <button
              onClick={handleCompare}
              disabled={comparing || loading}
              style={{
                padding: '0.75rem 1.5rem',
                background: comparing ? '#9ca3af' : '#f59e0b',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: comparing ? 'not-allowed' : 'pointer',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              {comparing ? (
                <>
                  <span style={{
                    width: '16px',
                    height: '16px',
                    border: '2px solid rgba(255,255,255,0.3)',
                    borderTopColor: 'white',
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite',
                  }} />
                  Comparing...
                </>
              ) : (
                <>🔍 Compare with Formula Master</>
              )}
            </button>
            <Link
              href="/batch-docx"
              style={{
                padding: '0.75rem 1.5rem',
                background: '#7c3aed',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: 'pointer',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                textDecoration: 'none',
              }}
            >
              📄 Batch DOCX Generation
            </Link>
            </div>
          </div>
        </div>

        {/* ── Detail Drill-Down Modal ─────────────────────── */}
        {detailModal && (() => {
          const { title: modalTitle, section, filterKey } = detailModal;
          const rows = section.productCodeDetails || [];
          const isStorageFilter = filterKey === 'storage-found' || filterKey === 'storage-missing';
          const isTherapeuticFilter = filterKey === 'therapeutic-found' || filterKey === 'therapeutic-missing';
          const isDocxStatusFilter =
            filterKey === 'docx-available' ||
            filterKey === 'docx-near-expiry' ||
            filterKey === 'docx-error' ||
            filterKey === 'docx-missing';
          const isSpecStatusFilter =
            filterKey === 'spec-found' ||
            filterKey === 'spec-near-expiry' ||
            filterKey === 'spec-error' ||
            filterKey === 'spec-missing' ||
            filterKey === 'spec-available';
          const isSpecFileFilter =
            filterKey === 'spec-docx-found' ||
            filterKey === 'spec-docx-missing' ||
            filterKey === 'spec-pdf-found' ||
            filterKey === 'spec-pdf-missing';

          // For storage filters: use pre-computed per-product-code details from the API
          // (same codesUniverse used to compute the count — guaranteed to match)
          const want = filterKey === 'storage-found';
          const storageRows = isStorageFilter
            ? (section.storageConditionDetails || []).filter(d => d.storageConditionFound === want)
            : [];

          // For therapeutic filters: use pre-computed per-product-code details from the API
          const wantTherapeutic = filterKey === 'therapeutic-found';
          const therapeuticRows = isTherapeuticFilter
            ? (section.therapeuticConditionDetails || []).filter(d => d.therapeuticConditionFound === wantTherapeutic)
            : [];

          // For DOCX filters: use per-product-code details from the API
          const docxRows = isDocxStatusFilter
            ? (section.docxFileDetails || []).filter(d => {
              if (filterKey === 'docx-available') return d.docxStatus === 'available';
              if (filterKey === 'docx-near-expiry') return d.docxStatus === 'near_expiry';
              if (filterKey === 'docx-error') return d.docxStatus === 'error';
              return d.docxStatus === 'missing';
            })
            : [];

          // For Spec filters: use per-product-code details from the API
          const specRows = isSpecStatusFilter
            ? (section.specDetails || []).filter(d => {
              if (filterKey === 'spec-available') return d.specStatus !== 'missing';
              if (filterKey === 'spec-found') return d.specStatus === 'found';
              if (filterKey === 'spec-near-expiry') return d.specStatus === 'near_expiry';
              if (filterKey === 'spec-error') return d.specStatus === 'error';
              return d.specStatus === 'missing';
            })
            : [];

          const specFileRows = isSpecFileFilter
            ? (section.specDetails || []).filter(d => {
              // only meaningful when spec exists
              if (d.specStatus === 'missing') return false;
              if (filterKey === 'spec-docx-found') return d.docxFound;
              if (filterKey === 'spec-docx-missing') return !d.docxFound;
              if (filterKey === 'spec-pdf-found') return d.pdfFound;
              return !d.pdfFound;
            })
            : [];

          type ProductCodeRow = DashboardSection['productCodeDetails'][number];
          const filtered: ProductCodeRow[] = (() => {
            if (!filterKey || filterKey === 'all') return rows;
            if (filterKey === 'pm-found')        return rows.filter(r => r.productMasterFound);
            if (filterKey === 'pm-missing')      return rows.filter(r => !r.productMasterFound);
            if (filterKey === 'batch-found')     return rows.filter(r => r.effectiveBatchNoFound);
            if (filterKey === 'batch-missing')   return rows.filter(r => !r.effectiveBatchNoFound);
            if (filterKey === 'product-codes')   return rows.filter(r => !!r.productCode);
            if (isTherapeuticFilter) return []; // handled by therapeuticRows
            if (isStorageFilter) return []; // handled by storageRows
            if (isDocxStatusFilter) return []; // handled by docxRows
            if (isSpecStatusFilter) return []; // handled by specRows
            if (isSpecFileFilter) return []; // handled by specFileRows
            return rows;
          })();

          const displayCount =
            isStorageFilter ? storageRows.length
              : isTherapeuticFilter ? therapeuticRows.length
                : isDocxStatusFilter ? docxRows.length
                  : isSpecStatusFilter ? specRows.length
                    : isSpecFileFilter ? specFileRows.length
                  : filtered.length;
          return (
            <div style={{
              position: 'fixed', inset: 0,
              backgroundColor: 'rgba(0,0,0,0.55)',
              display: 'flex', justifyContent: 'center', alignItems: 'center',
              zIndex: 9999,
            }} onClick={() => setDetailModal(null)}>
              <div style={{
                background: '#fff', borderRadius: '1rem',
                width: 'min(95vw, 1100px)', maxHeight: '85vh',
                overflow: 'hidden', display: 'flex', flexDirection: 'column',
                boxShadow: '0 25px 60px rgba(0,0,0,0.25)',
              }} onClick={e => e.stopPropagation()}>
                {/* Modal header */}
                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '1rem 1.5rem', borderBottom: '1px solid #e5e7eb',
                  background: '#f8fafc',
                }}>
                  <div>
                    <div style={{ fontWeight: '800', fontSize: '1rem', color: '#1e1b4b' }}>{modalTitle}</div>
                    <div style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.2rem' }}>
                      {displayCount} record{displayCount !== 1 ? 's' : ''} displayed
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    {(filterKey === 'spec-docx-missing' || filterKey === 'spec-pdf-missing' || filterKey === 'spec-missing' || filterKey === 'docx-missing' || filterKey === 'pm-missing' || filterKey === 'batch-missing' || filterKey === 'storage-missing' || filterKey === 'therapeutic-missing') && (
                      <button
                        onClick={() => {
                          const exportRows =
                            isStorageFilter ? storageRows.map(r => ({ 'MFC No': r.mfcNo, 'Product Code': r.productCode, 'Product Name': r.productName, 'Batches': r.batchCount, 'Storage Condition': r.storageCondition || '' }))
                            : isTherapeuticFilter ? therapeuticRows.map(r => ({ 'MFC No': r.mfcNo, 'Product Code': r.productCode, 'Product Name': r.productName, 'Batches': r.batchCount, 'Therapeutic Condition': r.therapeuticCondition || '' }))
                            : isDocxStatusFilter ? docxRows.map(r => ({ 'MFC No': r.mfcNo, 'Product Code': r.productCode, 'Product Name': r.productName, 'Batches': r.batchCount, 'DOCX Status': r.docxStatus }))
                            : isSpecStatusFilter ? specRows.map(r => ({ 'MFC No': r.mfcNo, 'Product Code': r.productCode, 'Product Name': r.productName, 'Review Date': r.reviewDate || '', 'Days': r.daysUntilExpiry ?? '', 'DOCX': r.docxFound ? 'FOUND' : 'MISSING', 'PDF': r.pdfFound ? 'FOUND' : 'MISSING', 'Status': r.specStatus }))
                            : isSpecFileFilter ? specFileRows.map(r => ({ 'MFC No': r.mfcNo, 'Product Code': r.productCode, 'Product Name': r.productName, 'Review Date': r.reviewDate || '', 'Days': r.daysUntilExpiry ?? '', 'DOCX': r.docxFound ? 'FOUND' : 'MISSING', 'PDF': r.pdfFound ? 'FOUND' : 'MISSING' }))
                            : filtered.map(r => ({ 'MFC No': r.mfcNo, 'Product Code': r.productCode, 'Product Name': r.productName }));

                          import('xlsx').then(XLSX => {
                            const ws = XLSX.utils.json_to_sheet(exportRows);
                            const wb = XLSX.utils.book_new();
                            XLSX.utils.book_append_sheet(wb, ws, 'Data');
                            XLSX.writeFile(wb, `${modalTitle.replace(/[^a-z0-9]/gi, '_')}.xlsx`);
                          });
                        }}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: '0.35rem',
                          padding: '0.4rem 0.9rem',
                          background: 'linear-gradient(135deg, #16a34a, #15803d)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '0.45rem',
                          fontSize: '0.75rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          boxShadow: '0 2px 6px rgba(22,163,74,0.35)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                        EXPORT EXCEL
                      </button>
                    )}
                    <button
                      onClick={() => setDetailModal(null)}
                      style={{
                        background: 'none', border: 'none', fontSize: '1.25rem',
                        cursor: 'pointer', color: '#9ca3af', lineHeight: 1,
                      }}
                    >✕</button>
                  </div>
                </div>
                {/* Table */}
                <div style={{ overflowY: 'auto', flex: 1 }}>
                  {isStorageFilter ? (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                      <thead style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 1 }}>
                        <tr>
                          {['MFC No', 'Product Code', 'Product Name', 'Batches', 'Storage Condition'].map(h => (
                            <th key={h} style={{ padding: '0.65rem 0.75rem', textAlign: 'left', color: '#6b7280', fontWeight: '700', fontSize: '0.72rem', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {storageRows.length === 0 ? (
                          <tr><td colSpan={5} style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>No records found</td></tr>
                        ) : storageRows.map((r, i) => (
                          <tr key={`${r.mfcNo}-${r.productCode}`} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#ede9fe', color: '#7c3aed', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.mfcNo}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#d1fae5', color: '#059669', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.productCode}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.productName}>
                              {r.productName || <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center', fontWeight: '700', color: r.batchCount > 0 ? '#059669' : '#9ca3af' }}>
                              {r.batchCount}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              {r.storageCondition
                                ? <code style={{ background: '#d1fae5', color: '#059669', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.storageCondition}</code>
                                : <span style={{ color: '#ef4444', fontSize: '0.7rem', fontWeight: '600' }}>— Missing</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : isTherapeuticFilter ? (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                      <thead style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 1 }}>
                        <tr>
                          {['MFC No', 'Product Code', 'Product Name', 'Batches', 'Therapeutic Condition'].map(h => (
                            <th key={h} style={{ padding: '0.65rem 0.75rem', textAlign: 'left', color: '#6b7280', fontWeight: '700', fontSize: '0.72rem', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {therapeuticRows.length === 0 ? (
                          <tr><td colSpan={5} style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>No records found</td></tr>
                        ) : therapeuticRows.map((r, i) => (
                          <tr key={`${r.mfcNo}-${r.productCode}`} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#ede9fe', color: '#7c3aed', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.mfcNo || '—'}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#d1fae5', color: '#059669', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.productCode}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.productName}>
                              {r.productName || <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center', fontWeight: '700', color: r.batchCount > 0 ? '#059669' : '#9ca3af' }}>
                              {r.batchCount}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              {r.therapeuticCondition
                                ? <code style={{ background: '#dbeafe', color: '#1d4ed8', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.therapeuticCondition}</code>
                                : <span style={{ color: '#ef4444', fontSize: '0.7rem', fontWeight: '600' }}>— Missing</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : isDocxStatusFilter ? (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                      <thead style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 1 }}>
                        <tr>
                          {['MFC No', 'Product Code', 'Product Name', 'Batches', 'DOCX Status'].map(h => (
                            <th key={h} style={{ padding: '0.65rem 0.75rem', textAlign: 'left', color: '#6b7280', fontWeight: '700', fontSize: '0.72rem', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {docxRows.length === 0 ? (
                          <tr><td colSpan={5} style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>No records found</td></tr>
                        ) : docxRows.map((r, i) => (
                          <tr key={`${r.mfcNo}-${r.productCode}`} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#ede9fe', color: '#7c3aed', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.mfcNo || '—'}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#d1fae5', color: '#059669', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.productCode}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151', maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.productName}>
                              {r.productName || <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center', fontWeight: '700', color: r.batchCount > 0 ? '#059669' : '#9ca3af' }}>
                              {r.batchCount}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <span style={{
                                padding: '0.15rem 0.45rem',
                                borderRadius: '0.35rem',
                                fontSize: '0.72rem',
                                fontWeight: '800',
                                background:
                                  r.docxStatus === 'available' ? '#d1fae5'
                                    : r.docxStatus === 'near_expiry' ? '#fef9c3'
                                      : r.docxStatus === 'error' ? '#ffedd5'
                                        : '#fee2e2',
                                color:
                                  r.docxStatus === 'available' ? '#059669'
                                    : r.docxStatus === 'near_expiry' ? '#92400e'
                                      : r.docxStatus === 'error' ? '#c2410c'
                                        : '#dc2626',
                              }}>
                                {r.docxStatus.replace('_', ' ')}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : isSpecStatusFilter ? (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                      <thead style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 1 }}>
                        <tr>
                          {[
                            'MFC No',
                            'Product Code',
                            'Product Name',
                            'Review Date',
                            'Days',
                            'DOCX',
                            'PDF',
                            'Status',
                            ...(filterKey === 'spec-error' ? ['Error Reason'] : []),
                          ].map(h => (
                            <th key={h} style={{ padding: '0.65rem 0.75rem', textAlign: 'left', color: '#6b7280', fontWeight: '700', fontSize: '0.72rem', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {specRows.length === 0 ? (
                          <tr><td colSpan={filterKey === 'spec-error' ? 9 : 8} style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>No records found</td></tr>
                        ) : specRows.map((r, i) => (
                          <tr key={`${r.mfcNo}-${r.productCode}`} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#ede9fe', color: '#7c3aed', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.mfcNo || '—'}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#d1fae5', color: '#059669', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.productCode}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.productName}>
                              {r.productName || <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151', whiteSpace: 'nowrap' }}>
                              {r.reviewDate || <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151' }}>
                              {typeof r.daysUntilExpiry === 'number' ? r.daysUntilExpiry : <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', fontWeight: '900', color: r.docxFound ? '#059669' : '#dc2626' }}>
                              {r.docxFound ? 'FOUND' : 'MISSING'}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', fontWeight: '900', color: r.pdfFound ? '#059669' : '#dc2626' }}>
                              {r.pdfFound ? 'FOUND' : 'MISSING'}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <span style={{
                                padding: '0.15rem 0.45rem',
                                borderRadius: '0.35rem',
                                fontSize: '0.72rem',
                                fontWeight: '900',
                                background:
                                  r.specStatus === 'found' ? '#d1fae5'
                                    : r.specStatus === 'near_expiry' ? '#fef9c3'
                                      : r.specStatus === 'error' ? '#ffedd5'
                                        : '#fee2e2',
                                color:
                                  r.specStatus === 'found' ? '#059669'
                                    : r.specStatus === 'near_expiry' ? '#92400e'
                                      : r.specStatus === 'error' ? '#c2410c'
                                        : '#dc2626',
                              }}>
                                {r.specStatus.replace('_', ' ')}
                              </span>
                            </td>
                            {filterKey === 'spec-error' && (
                              <td style={{ padding: '0.5rem 0.75rem', color: '#374151', maxWidth: 320 }}>
                                {r.errorReason || <span style={{ color: '#9ca3af' }}>—</span>}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : isSpecFileFilter ? (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                      <thead style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 1 }}>
                        <tr>
                          {['MFC No', 'Product Code', 'Product Name', 'Review Date', 'Days', 'DOCX', 'PDF'].map(h => (
                            <th key={h} style={{ padding: '0.65rem 0.75rem', textAlign: 'left', color: '#6b7280', fontWeight: '700', fontSize: '0.72rem', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {specFileRows.length === 0 ? (
                          <tr><td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>No records found</td></tr>
                        ) : specFileRows.map((r, i) => (
                          <tr key={`${r.mfcNo}-${r.productCode}`} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#ede9fe', color: '#7c3aed', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.mfcNo || '—'}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#d1fae5', color: '#059669', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.productCode}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.productName}>
                              {r.productName || <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151', whiteSpace: 'nowrap' }}>
                              {r.reviewDate || <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151' }}>
                              {typeof r.daysUntilExpiry === 'number' ? r.daysUntilExpiry : <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', fontWeight: '900', color: r.docxFound ? '#059669' : '#dc2626' }}>
                              {r.docxFound ? 'FOUND' : 'MISSING'}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', fontWeight: '900', color: r.pdfFound ? '#059669' : '#dc2626' }}>
                              {r.pdfFound ? 'FOUND' : 'MISSING'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                      <thead style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 1 }}>
                        <tr>
                          {['MFC No', 'Product Code', 'Product Name', 'Batches', 'Eff. Batch No', 'PM', 'Status'].map(h => (
                            <th key={h} style={{ padding: '0.65rem 0.75rem', textAlign: 'left', color: '#6b7280', fontWeight: '700', fontSize: '0.72rem', borderBottom: '1px solid #e5e7eb', whiteSpace: 'nowrap' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.length === 0 ? (
                          <tr><td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>No records found</td></tr>
                        ) : filtered.map((r, i: number) => (
                          <tr key={`${r.productCode}-${i}`} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#ede9fe', color: '#7c3aed', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.mfcNo || '—'}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <code style={{ background: '#d1fae5', color: '#059669', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.productCode || '—'}</code>
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', color: '#374151', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.productName}>
                              {r.productName || <span style={{ color: '#9ca3af' }}>—</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center', fontWeight: '700', color: (r.batchCount ?? 0) > 0 ? '#059669' : '#9ca3af' }}>
                              {r.batchCount ?? 0}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              {r.effectiveBatchNoFound
                                ? <code style={{ background: '#fef3c7', color: '#d97706', padding: '0.1rem 0.4rem', borderRadius: '0.25rem' }}>{r.effectiveBatchNo || 'FOUND'}</code>
                                : <span style={{ color: '#ef4444', fontSize: '0.7rem', fontWeight: '600' }}>— Missing</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                              {r.productMasterFound
                                ? <span style={{ color: '#059669' }}>✓</span>
                                : <span style={{ color: '#ef4444' }}>✗</span>}
                            </td>
                            <td style={{ padding: '0.5rem 0.75rem' }}>
                              <span style={{
                                padding: '0.15rem 0.4rem',
                                borderRadius: '0.25rem',
                                fontSize: '0.7rem',
                                fontWeight: '800',
                                background:
                                  r.specStatus === 'found' ? '#d1fae5'
                                    : r.specStatus === 'near_expiry' ? '#fef9c3'
                                      : r.specStatus === 'error' ? '#ffedd5'
                                        : '#fee2e2',
                                color:
                                  r.specStatus === 'found' ? '#059669'
                                    : r.specStatus === 'near_expiry' ? '#92400e'
                                      : r.specStatus === 'error' ? '#c2410c'
                                        : '#dc2626',
                              }}>
                                {String(r.specStatus).replace('_', ' ')}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* ── Stored Results Table Modal (from backend) ─────────── */}
        {showStoredResults && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(0,0,0,0.55)',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              zIndex: 9998,
            }}
            onClick={() => setShowStoredResults(false)}
          >
            <div
              style={{
                background: '#fff',
                borderRadius: '1rem',
                width: 'min(96vw, 1300px)',
                maxHeight: '88vh',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                boxShadow: '0 25px 60px rgba(0,0,0,0.25)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '1rem 1.5rem',
                  borderBottom: '1px solid #e5e7eb',
                  background: '#f8fafc',
                }}
              >
                <div>
                  <div style={{ fontWeight: '800', fontSize: '1rem', color: '#111827' }}>
                    Stored DOCX Data Table
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.2rem' }}>
                    {storedResultsLoading ? 'Loading…' : `${storedResults.length} record${storedResults.length !== 1 ? 's' : ''}`}
                    {storedResultsError ? ` • Error: ${storedResultsError}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    onClick={() => loadStoredResults()}
                    disabled={storedResultsLoading}
                    style={{
                      background: storedResultsLoading ? '#e5e7eb' : '#111827',
                      color: storedResultsLoading ? '#9ca3af' : '#fff',
                      border: 'none',
                      borderRadius: '0.5rem',
                      padding: '0.5rem 0.9rem',
                      cursor: storedResultsLoading ? 'not-allowed' : 'pointer',
                      fontWeight: '700',
                      fontSize: '0.8rem',
                    }}
                  >
                    Refresh
                  </button>
                  <button
                    onClick={() => setShowStoredResults(false)}
                    style={{
                      background: 'transparent',
                      border: '1px solid #d1d5db',
                      borderRadius: '0.5rem',
                      padding: '0.5rem 0.9rem',
                      cursor: 'pointer',
                      fontWeight: '700',
                      fontSize: '0.8rem',
                      color: '#374151',
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>

              <div style={{ overflowY: 'auto', flex: 1 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead style={{ position: 'sticky', top: 0, background: '#f8fafc', zIndex: 1 }}>
                    <tr>
                      {['File', 'Validated', 'Compliant', 'Score', 'Batch Status', 'Valid', 'Mismatch', 'Invalid', 'Data'].map(h => (
                        <th
                          key={h}
                          style={{
                            padding: '0.65rem 0.75rem',
                            textAlign: 'left',
                            color: '#6b7280',
                            fontWeight: '700',
                            fontSize: '0.72rem',
                            borderBottom: '1px solid #e5e7eb',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {!storedResultsLoading && storedResults.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '3rem', color: '#9ca3af' }}>
                          No stored results found.
                        </td>
                      </tr>
                    ) : (
                      storedResults.map((r, i) => (
                        <tr key={r.id || i} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: '700', color: '#111827', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.fileName}>
                            {r.fileName}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', color: '#374151', whiteSpace: 'nowrap' }}>
                            {r.validatedAt ? new Date(r.validatedAt).toLocaleString() : '—'}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: '800', color: r.isCompliant ? '#059669' : '#dc2626' }}>
                            {r.isCompliant ? 'YES' : 'NO'}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', color: '#374151' }}>
                            {typeof r.complianceScore === 'number' ? r.complianceScore.toFixed(1) : '—'}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', color: '#374151' }}>
                            {r.batchStatus || '—'}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', color: '#059669', fontWeight: '800' }}>
                            {r.validFieldsCount ?? 0}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', color: '#f59e0b', fontWeight: '800' }}>
                            {r.mismatchesCount ?? 0}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', color: '#dc2626', fontWeight: '800' }}>
                            {r.invalidFieldsCount ?? 0}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            <button
                              onClick={() => setStoredJsonModal({ title: r.fileName, json: r.extractedData })}
                              style={{
                                background: '#ede9fe',
                                border: '1px solid #c4b5fd',
                                color: '#5b21b6',
                                borderRadius: '0.5rem',
                                padding: '0.25rem 0.6rem',
                                cursor: 'pointer',
                                fontWeight: '800',
                                fontSize: '0.75rem',
                              }}
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── Stored JSON Modal ───────────────────────────────── */}
        {storedJsonModal && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(0,0,0,0.55)',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              zIndex: 9999,
            }}
            onClick={() => setStoredJsonModal(null)}
          >
            <div
              style={{
                background: '#0b1020',
                color: '#e5e7eb',
                borderRadius: '1rem',
                width: 'min(96vw, 1100px)',
                maxHeight: '85vh',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                boxShadow: '0 25px 60px rgba(0,0,0,0.35)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.9rem 1.25rem', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ fontWeight: '900', fontSize: '0.9rem' }}>Extracted Data — {storedJsonModal.title}</div>
                <button
                  onClick={() => setStoredJsonModal(null)}
                  style={{ background: 'transparent', border: '1px solid rgba(255,255,255,0.15)', color: '#e5e7eb', borderRadius: '0.5rem', padding: '0.35rem 0.7rem', cursor: 'pointer', fontWeight: '800', fontSize: '0.75rem' }}
                >
                  Close
                </button>
              </div>
              <pre style={{ margin: 0, padding: '1rem 1.25rem', overflow: 'auto', fontSize: '0.75rem', lineHeight: 1.4 }}>
{JSON.stringify(storedJsonModal.json, null, 2)}
              </pre>
            </div>
          </div>
        )}

        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

        {/* Periodic Revision Notification Banner */}
        {revisionsDue > 0 && (
          <div style={{
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            borderRadius: '0.75rem',
            padding: '1rem 1.5rem',
            marginBottom: '1.5rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontSize: '1.5rem' }}>🔔</span>
              <div>
                <div style={{ color: '#92400e', fontWeight: '600', fontSize: '1rem' }}>
                  {revisionsDue} Document{revisionsDue > 1 ? 's' : ''} Due for Periodic Revision
                </div>
                <div style={{ color: '#b45309', fontSize: '0.875rem' }}>
                  Review dates have been reached. Click to manage revisions.
                </div>
              </div>
            </div>
            <button
              onClick={handleOpenRevisionSection}
              style={{
                padding: '0.625rem 1.25rem',
                background: '#f59e0b',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: 'pointer',
                fontWeight: '600',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              📝 {showRevisionSection ? 'Hide Revisions ↑' : 'Manage Revisions ↓'}
            </button>
          </div>
        )}

        {/* Periodic Revision Management Section */}
        {showRevisionSection && (
          <div ref={revisionSectionRef} style={{
            background: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: '0.75rem',
            marginBottom: '1.5rem',
            overflow: 'hidden',
            boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
          }}>
            {/* Section Header */}
            <div style={{
              padding: '1rem 1.5rem',
              borderBottom: '1px solid #f1f5f9',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1rem',
            }}>
              <h3 style={{
                margin: 0,
                color: '#1e1b4b',
                fontSize: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}>
                🔔 Periodic Revision Management
              </h3>
              <button
                onClick={() => setShowRevisionSection(false)}
                style={{
                  background: '#f1f5f9',
                  border: '1px solid #e5e7eb',
                  color: '#6b7280',
                  padding: '0.5rem 1rem',
                  borderRadius: '0.375rem',
                  cursor: 'pointer',
                }}
              >
                ✕ Close
              </button>
            </div>

            {/* Tabs */}
            <div style={{
              display: 'flex',
              gap: '0.5rem',
              padding: '1rem 1.5rem',
              borderBottom: '1px solid #f1f5f9',
            }}>
              <button
                onClick={() => handleRevisionTabChange('due')}
                style={{
                  padding: '0.625rem 1.25rem',
                  background: revisionTab === 'due' ? '#7c3aed' : 'transparent',
                  color: revisionTab === 'due' ? 'white' : '#6b7280',
                  borderRadius: '0.5rem',
                  border: revisionTab === 'due' ? 'none' : '1px solid #e5e7eb',
                  cursor: 'pointer',
                  fontWeight: revisionTab === 'due' ? '600' : 'normal',
                  fontSize: '0.875rem',
                }}
              >
                📋 Documents Due ({dueDocuments.length})
              </button>
              <button
                onClick={() => handleRevisionTabChange('logs')}
                style={{
                  padding: '0.625rem 1.25rem',
                  background: revisionTab === 'logs' ? '#7c3aed' : 'transparent',
                  color: revisionTab === 'logs' ? 'white' : '#6b7280',
                  borderRadius: '0.5rem',
                  border: revisionTab === 'logs' ? 'none' : '1px solid #e5e7eb',
                  cursor: 'pointer',
                  fontWeight: revisionTab === 'logs' ? '600' : 'normal',
                  fontSize: '0.875rem',
                }}
              >
                📜 Revision History ({revisionLogs.length})
              </button>
            </div>

            {/* Search and Actions */}
            <div style={{
              padding: '1rem 1.5rem',
              display: 'flex',
              gap: '1rem',
              alignItems: 'center',
              flexWrap: 'wrap',
              borderBottom: '1px solid #f1f5f9',
            }}>
              <input
                type="text"
                placeholder="🔍 Search documents..."
                value={revisionSearchTerm}
                onChange={(e) => setRevisionSearchTerm(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: '200px',
                  padding: '0.75rem 1rem',
                  background: '#f9fafb',
                  border: '1px solid #e5e7eb',
                  borderRadius: '0.5rem',
                  color: '#374151',
                  fontSize: '0.875rem',
                }}
              />
              {revisionTab === 'due' && filteredDueDocuments.length > 0 && (
                <>
                  <button
                    onClick={toggleSelectAll}
                    style={{
                      padding: '0.625rem 1rem',
                      background: '#ede9fe',
                      border: '1px solid #c4b5fd',
                      borderRadius: '0.5rem',
                      color: '#6d28d9',
                      cursor: 'pointer',
                      fontWeight: '600',
                      fontSize: '0.875rem',
                    }}
                  >
                    {selectedDocs.size === filteredDueDocuments.length ? '☑️ Deselect All' : '☐ Select All'}
                  </button>
                  <button
                    onClick={handleReviseAll}
                    disabled={selectedDocs.size === 0 || bulkProcessing}
                    style={{
                      padding: '0.625rem 1.25rem',
                      background: selectedDocs.size === 0 || bulkProcessing ? '#9ca3af' : '#10b981',
                      color: 'white',
                      border: 'none',
                      borderRadius: '0.5rem',
                      cursor: selectedDocs.size === 0 || bulkProcessing ? 'not-allowed' : 'pointer',
                      fontWeight: '600',
                      fontSize: '0.875rem',
                    }}
                  >
                    {bulkProcessing
                      ? '⏳ Processing...'
                      : `📝 Revise Selected (${selectedDocs.size})`}
                  </button>
                </>
              )}
            </div>

            {/* Due Documents Tab Content */}
            {revisionTab === 'due' && (
              <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
                {dueDocuments.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: '#6b7280' }}>
                    <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>✅</div>
                    <p>No documents due for review!</p>
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc' }}>
                        <th style={revThStyle}>
                          <input
                            type="checkbox"
                            checked={selectedDocs.size === filteredDueDocuments.length && filteredDueDocuments.length > 0}
                            onChange={toggleSelectAll}
                            style={{ cursor: 'pointer' }}
                          />
                        </th>
                        <th style={revThStyle} onClick={() => handleDueSort('fileName')}>
                          Document {dueSortField === 'fileName' && (dueSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle} onClick={() => handleDueSort('productCode')}>
                          Product Code {dueSortField === 'productCode' && (dueSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle} onClick={() => handleDueSort('specificationNo')}>
                          Specification {dueSortField === 'specificationNo' && (dueSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle} onClick={() => handleDueSort('reviewDate')}>
                          Review Date {dueSortField === 'reviewDate' && (dueSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle} onClick={() => handleDueSort('daysPastDue')}>
                          Days Overdue {dueSortField === 'daysPastDue' && (dueSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedDueDocuments.map((doc, idx) => (
                        <tr 
                          key={idx}
                          style={{ 
                            borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
                            background: doc.daysPastDue > 30 
                              ? 'rgba(239, 68, 68, 0.1)' 
                              : idx % 2 === 0 ? 'transparent' : 'rgba(15, 23, 42, 0.3)',
                          }}
                        >
                          <td style={revTdStyle}>
                            <input
                              type="checkbox"
                              checked={selectedDocs.has(doc.fileName)}
                              onChange={() => toggleDocSelection(doc.fileName)}
                              style={{ cursor: 'pointer' }}
                            />
                          </td>
                          <td style={revTdStyle}>
                            <div style={{ fontWeight: '600', color: '#f8fafc' }}>{doc.fileName}</div>
                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{doc.productName}</div>
                          </td>
                          <td style={revTdStyle}>
                            <code style={{ 
                              padding: '0.25rem 0.5rem',
                              background: 'rgba(59, 130, 246, 0.15)',
                              borderRadius: '0.25rem',
                              fontSize: '0.85rem',
                              color: '#60a5fa',
                              fontWeight: '600',
                            }}>
                              {doc.productCode || '-'}
                            </code>
                          </td>
                          <td style={revTdStyle}>
                            <div style={{ color: '#f8fafc' }}>{doc.specificationNo || '-'}</div>
                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>v{doc.versionNo || '?'}</div>
                          </td>
                          <td style={revTdStyle}>{doc.reviewDate}</td>
                          <td style={revTdStyle}>
                            <span style={{
                              padding: '0.25rem 0.75rem',
                              borderRadius: '9999px',
                              fontSize: '0.75rem',
                              fontWeight: '600',
                              background: doc.daysPastDue > 30 
                                ? 'rgba(239, 68, 68, 0.2)' 
                                : doc.daysPastDue > 0 
                                  ? 'rgba(251, 191, 36, 0.2)'
                                  : 'rgba(34, 197, 94, 0.2)',
                              color: doc.daysPastDue > 30 
                                ? '#fca5a5' 
                                : doc.daysPastDue > 0 
                                  ? '#fcd34d'
                                  : '#86efac',
                            }}>
                              {doc.daysPastDue > 0 ? `${doc.daysPastDue} days` : 'Due today'}
                            </span>
                          </td>
                          <td style={revTdStyle}>
                            <button
                              onClick={() => openRevisionModal(doc)}
                              style={{
                                padding: '0.4rem 0.75rem',
                                background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
                                color: 'white',
                                border: 'none',
                                borderRadius: '0.375rem',
                                cursor: 'pointer',
                                fontWeight: '600',
                                fontSize: '0.8rem',
                              }}
                            >
                              📝 Revise
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* Revision Logs Tab Content */}
            {revisionTab === 'logs' && (
              <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
                {revisionLoading ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                    Loading revision logs...
                  </div>
                ) : revisionLogs.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                    No revision logs found.
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                    <thead>
                      <tr style={{ background: 'rgba(15, 23, 42, 0.7)' }}>
                        <th style={revThStyle} onClick={() => handleLogSort('revisedAt')}>
                          Date {logSortField === 'revisedAt' && (logSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle} onClick={() => handleLogSort('fileName')}>
                          Document {logSortField === 'fileName' && (logSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle} onClick={() => handleLogSort('productCode')}>
                          Product {logSortField === 'productCode' && (logSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle} onClick={() => handleLogSort('previousSpecNo')}>
                          Previous {logSortField === 'previousSpecNo' && (logSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle} onClick={() => handleLogSort('newSpecNo')}>
                          New {logSortField === 'newSpecNo' && (logSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle} onClick={() => handleLogSort('revisedBy')}>
                          Revised By {logSortField === 'revisedBy' && (logSortDir === 'asc' ? '↑' : '↓')}
                        </th>
                        <th style={revThStyle}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedRevisionLogs.map((log, idx) => (
                        <tr 
                          key={log._id} 
                          style={{ 
                            borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
                            background: idx % 2 === 0 ? 'transparent' : 'rgba(15, 23, 42, 0.3)',
                          }}
                        >
                          <td style={revTdStyle}>{new Date(log.revisedAt).toLocaleDateString()}</td>
                          <td style={revTdStyle}>{log.fileName}</td>
                          <td style={revTdStyle}>
                            <code style={{ 
                              padding: '0.25rem 0.5rem',
                              background: 'rgba(59, 130, 246, 0.1)',
                              borderRadius: '0.25rem',
                              fontSize: '0.8rem',
                              color: '#60a5fa',
                            }}>
                              {log.productCode}
                            </code>
                          </td>
                          <td style={revTdStyle}>
                            <div style={{ color: '#f8fafc' }}>{log.previousSpecNo}</div>
                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>v{log.previousVersion}</div>
                          </td>
                          <td style={revTdStyle}>
                            <div style={{ color: '#86efac', fontWeight: '600' }}>{log.newSpecNo}</div>
                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>v{log.newVersion}</div>
                          </td>
                          <td style={revTdStyle}>{log.revisedBy}</td>
                          <td style={revTdStyle}>
                            <span style={{
                              padding: '0.25rem 0.75rem',
                              borderRadius: '9999px',
                              fontSize: '0.75rem',
                              fontWeight: '600',
                              background: log.status === 'completed' 
                                ? 'rgba(34, 197, 94, 0.2)' 
                                : 'rgba(251, 191, 36, 0.2)',
                              color: log.status === 'completed' ? '#86efac' : '#fcd34d',
                            }}>
                              {log.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        )}

        {/* Import Result */}
        {importResult && (
          <div style={{
            background: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            borderRadius: '0.75rem',
            padding: '1rem',
            marginBottom: '1.5rem',
            color: '#6ee7b7',
          }}>
            <strong>Import Complete!</strong>
            <div style={{ marginTop: '0.5rem', display: 'flex', gap: '2rem', flexWrap: 'wrap' }}>
              <span>📁 Total Files: {importResult.totalFiles}</span>
              <span>✅ Imported: {importResult.imported}</span>
              <span>⏭️ Skipped (duplicates): {importResult.skipped}</span>
              <span>❌ Errors: {importResult.errors}</span>
            </div>
          </div>
        )}

        {/* Comparison Result */}
        {showComparison && comparisonResult && (
          <div style={{
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            borderRadius: '0.75rem',
            padding: '1.5rem',
            marginBottom: '1.5rem',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ color: '#fbbf24', margin: 0, fontSize: '1.25rem' }}>
                🔍 Comparison: Formula Master vs DOCX Specs
              </h3>
              <button
                onClick={() => setShowComparison(false)}
                style={{
                  background: 'rgba(255,255,255,0.1)',
                  border: 'none',
                  color: '#94a3b8',
                  padding: '0.5rem 1rem',
                  borderRadius: '0.375rem',
                  cursor: 'pointer',
                }}
              >
                ✕ Close
              </button>
            </div>
            
            {/* Summary Cards */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: '0.75rem',
              marginBottom: '1.5rem',
            }}>
              <div style={{ background: 'rgba(96, 165, 250, 0.2)', padding: '0.75rem', borderRadius: '0.5rem' }}>
                <div style={{ color: '#93c5fd', fontSize: '0.7rem' }}>Formula Master Records</div>
                <div style={{ color: '#60a5fa', fontSize: '1.25rem', fontWeight: '700' }}>
                  {comparisonResult.summary.totalInFormulaMaster}
                </div>
              </div>
              <div style={{ background: 'rgba(52, 211, 153, 0.2)', padding: '0.75rem', borderRadius: '0.5rem' }}>
                <div style={{ color: '#6ee7b7', fontSize: '0.7rem' }}>Found in DOCX</div>
                <div style={{ color: '#34d399', fontSize: '1.25rem', fontWeight: '700' }}>
                  {comparisonResult.summary.foundInDocx}
                </div>
              </div>
              <div style={{ background: 'rgba(248, 113, 113, 0.2)', padding: '0.75rem', borderRadius: '0.5rem' }}>
                <div style={{ color: '#fca5a5', fontSize: '0.7rem' }}>Missing Product Codes</div>
                <div style={{ color: '#f87171', fontSize: '1.25rem', fontWeight: '700' }}>
                  {comparisonResult.summary.missingProductCodesCount}
                </div>
              </div>
              <div style={{ background: 'rgba(251, 191, 36, 0.2)', padding: '0.75rem', borderRadius: '0.5rem' }}>
                <div style={{ color: '#fcd34d', fontSize: '0.7rem' }}>Missing MFCs</div>
                <div style={{ color: '#fbbf24', fontSize: '1.25rem', fontWeight: '700' }}>
                  {comparisonResult.summary.missingMfcsCount}
                </div>
              </div>
              <div style={{ background: 'rgba(167, 139, 250, 0.2)', padding: '0.75rem', borderRadius: '0.5rem' }}>
                <div style={{ color: '#c4b5fd', fontSize: '0.7rem' }}>DOCX Specs Total</div>
                <div style={{ color: '#a78bfa', fontSize: '1.25rem', fontWeight: '700' }}>
                  {comparisonResult.summary.totalInDocxSpecs}
                </div>
              </div>
            </div>
            
            {/* Missing Product Codes Section */}
            {comparisonResult.missingProductCodes.length > 0 && (
              <div style={{
                background: 'rgba(15, 23, 42, 0.5)',
                borderRadius: '0.5rem',
                overflow: 'hidden',
                marginBottom: '1rem',
              }}>
                <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid rgba(248, 113, 113, 0.3)' }}>
                  <h4 style={{ color: '#f87171', margin: 0, fontSize: '1rem' }}>
                    ⚠️ Product Codes in Formula Master but NOT in DOCX ({comparisonResult.missingProductCodes.length})
                  </h4>
                </div>
                <div style={{ padding: '1rem', maxHeight: '200px', overflowY: 'auto' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    {comparisonResult.missingProductCodes.map((code: string, idx: number) => (
                      <span key={idx} style={{
                        padding: '0.25rem 0.75rem',
                        background: 'rgba(248, 113, 113, 0.2)',
                        borderRadius: '0.25rem',
                        fontSize: '0.8rem',
                        color: '#fca5a5',
                        fontFamily: 'monospace',
                      }}>
                        {code}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
            
            {/* Missing MFCs Section */}
            {comparisonResult.missingMfcs.length > 0 && (
              <div style={{
                background: 'rgba(15, 23, 42, 0.5)',
                borderRadius: '0.5rem',
                overflow: 'hidden',
                marginBottom: '1rem',
              }}>
                <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid rgba(251, 191, 36, 0.3)' }}>
                  <h4 style={{ color: '#fbbf24', margin: 0, fontSize: '1rem' }}>
                    ⚠️ MFC Numbers in Formula Master but NOT in DOCX ({comparisonResult.missingMfcs.length})
                  </h4>
                </div>
                <div style={{ padding: '1rem', maxHeight: '200px', overflowY: 'auto' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    {comparisonResult.missingMfcs.map((mfc: string, idx: number) => (
                      <span key={idx} style={{
                        padding: '0.25rem 0.75rem',
                        background: 'rgba(251, 191, 36, 0.2)',
                        borderRadius: '0.25rem',
                        fontSize: '0.8rem',
                        color: '#fcd34d',
                        fontFamily: 'monospace',
                      }}>
                        {mfc}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
            
            {/* Detailed Missing Records Table */}
            {comparisonResult.missingBoth.length > 0 && (
              <div style={{
                background: 'rgba(15, 23, 42, 0.5)',
                borderRadius: '0.5rem',
                overflow: 'hidden',
              }}>
                <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid rgba(248, 113, 113, 0.3)' }}>
                  <h4 style={{ color: '#f87171', margin: 0, fontSize: '1rem' }}>
                    🚫 Records Missing Both MFC AND Product Code ({comparisonResult.missingBoth.length})
                  </h4>
                </div>
                <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                    <thead>
                      <tr style={{ background: 'rgba(15, 23, 42, 0.7)' }}>
                        <th style={{ padding: '0.5rem', textAlign: 'left', color: '#94a3b8' }}>MFC No</th>
                        <th style={{ padding: '0.5rem', textAlign: 'left', color: '#94a3b8' }}>Product Code</th>
                        <th style={{ padding: '0.5rem', textAlign: 'left', color: '#94a3b8' }}>Product Name</th>
                        <th style={{ padding: '0.5rem', textAlign: 'left', color: '#94a3b8' }}>Specification</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparisonResult.missingBoth.map((entry: MissingEntry, idx: number) => (
                        <tr key={idx} style={{
                          borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
                          background: idx % 2 === 0 ? 'transparent' : 'rgba(15, 23, 42, 0.3)',
                        }}>
                          <td style={{ padding: '0.5rem', color: '#fbbf24' }}>
                            <code>{entry.masterCardNo || '—'}</code>
                          </td>
                          <td style={{ padding: '0.5rem', color: '#f87171' }}>
                            <code>{entry.productCode || '—'}</code>
                          </td>
                          <td style={{ padding: '0.5rem', color: '#e2e8f0', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {entry.productName || '—'}
                          </td>
                          <td style={{ padding: '0.5rem', color: '#94a3b8' }}>
                            {entry.specification || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            
            {comparisonResult.missingProductCodes.length === 0 && comparisonResult.missingMfcs.length === 0 && (
              <div style={{ textAlign: 'center', padding: '2rem', color: '#34d399' }}>
                ✅ All MFCs and Product Codes from Formula Master are present in DOCX Specifications!
              </div>
            )}
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '0.75rem',
            padding: '1rem',
            marginBottom: '1.5rem',
            color: '#fca5a5',
          }}>
            {error}
          </div>
        )}

        {/* Loading State */}
        {loading && !data && (
          <div style={{
            textAlign: 'center',
            padding: '4rem',
            color: '#94a3b8',
          }}>
            <div style={{
              width: '48px',
              height: '48px',
              border: '4px solid rgba(16, 185, 129, 0.3)',
              borderTopColor: '#10b981',
              borderRadius: '50%',
              margin: '0 auto 1rem',
              animation: 'spin 1s linear infinite',
            }} />
            <p>Loading data from MongoDB...</p>
          </div>
        )}

        {/* Empty State */}
        {data && data.records.length === 0 && !loading && (
          <div style={{
            textAlign: 'center',
            padding: '4rem',
            color: '#6b7280',
            background: '#fff',
            borderRadius: '0.75rem',
            border: '1px solid #e5e7eb',
          }}>
            <p style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>📭 No records in database</p>
            <p>Click &quot;Import from DOCX Files&quot; to parse and store DOCX data.</p>
          </div>
        )}

        {/* ── MFC Capsule Dashboard ─────────────────────────────── */}
        <div style={{ marginBottom: '2rem' }}>
          {dashboardLoading ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
              <div style={{ width: '40px', height: '40px', border: '3px solid #e5e7eb', borderTopColor: '#6366f1', borderRadius: '50%', margin: '0 auto 1rem', animation: 'spin 1s linear infinite' }} />
              <p style={{ margin: 0 }}>Loading MFC Dashboard...</p>
            </div>
          ) : dashboard ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {dashboard.reconciliation && (
                <BatchReconciliationWidget data={dashboard.reconciliation} />
              )}
              <MfcDashboardSection
                title="MFCs with Manufactured Batches"
                icon="🏭"
                accentColor="#10b981"
                borderColor="#6ee7b7"
                bgColor="#f0fdf4"
                data={dashboard.manufactured}
                onCapsuleClick={(filterKey, label) => setDetailModal({ title: `Manufactured — ${label}`, section: dashboard.manufactured, filterKey })}
              />
              <MfcDashboardSection
                title="MFCs with Non-Manufactured Batches"
                icon="📦"
                accentColor="#6366f1"
                borderColor="#c4b5fd"
                bgColor="#f5f3ff"
                data={dashboard.nonManufactured}
                onCapsuleClick={(filterKey, label) => setDetailModal({ title: `Non-Manufactured — ${label}`, section: dashboard.nonManufactured, filterKey })}
              />
              <MfcDashboardSection
                title="MFCs with Special Categories"
                subtitle="Placebo · Media Fill · Mediafill"
                icon="🧪"
                accentColor="#f59e0b"
                borderColor="#fcd34d"
                bgColor="#fffbeb"
                data={dashboard.special}
                onCapsuleClick={(filterKey, label) => setDetailModal({ title: `Special — ${label}`, section: dashboard.special, filterKey })}
              />
            </div>
          ) : null}
        </div>

        {/* Legacy DOCX Data Table (original dashboard UI) — opened via button */}
        {showLegacyDocxTable && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(0,0,0,0.65)',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              zIndex: 9997,
              padding: '1rem',
            }}
            onClick={() => setShowLegacyDocxTable(false)}
          >
            <div
              style={{
                width: 'min(98vw, 1600px)',
                maxHeight: '92vh',
                overflow: 'hidden',
                borderRadius: '1rem',
                background: 'linear-gradient(135deg, #0f172a, #1e293b)',
                border: '1px solid rgba(255,255,255,0.12)',
                boxShadow: '0 25px 70px rgba(0,0,0,0.45)',
                display: 'flex',
                flexDirection: 'column',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  padding: '0.9rem 1.25rem',
                  borderBottom: '1px solid rgba(255,255,255,0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                }}
              >
                <div>
                  <div style={{ color: '#e2e8f0', fontWeight: '900', fontSize: '1rem' }}>DOCX Specifications Database</div>
                  <div style={{ color: '#94a3b8', fontSize: '0.75rem', marginTop: 2 }}>
                    Extracted DOCX header data stored in MongoDB
                  </div>
                </div>
                <button
                  onClick={() => setShowLegacyDocxTable(false)}
                  style={{
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.18)',
                    color: '#e2e8f0',
                    borderRadius: '0.6rem',
                    padding: '0.45rem 0.9rem',
                    cursor: 'pointer',
                    fontWeight: '800',
                    fontSize: '0.8rem',
                  }}
                >
                  Close
                </button>
              </div>

              <div style={{ overflowY: 'auto', padding: '1rem 1.25rem' }}>
        {/* Stats Cards */}
        {stats && stats.total > 0 && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '1rem',
            marginBottom: '1.5rem',
          }}>
            <StatCard title="Total Records" value={stats.total} color="#60a5fa" onClick={() => setStatusFilter('all')} isActive={statusFilter === 'all'} />
            <StatCard title="With Product Code" value={stats.withProductCode} color="#34d399" onClick={() => setStatusFilter(statusFilter === 'with-product-code' ? 'all' : 'with-product-code')} isActive={statusFilter === 'with-product-code'} />
            <StatCard title="With MFC No" value={stats.withMfcNo} color="#a78bfa" onClick={() => setStatusFilter(statusFilter === 'with-mfc-no' ? 'all' : 'with-mfc-no')} isActive={statusFilter === 'with-mfc-no'} />
            <StatCard title="With Spec No" value={stats.withSpecNo} color="#fbbf24" onClick={() => setStatusFilter(statusFilter === 'with-spec-no' ? 'all' : 'with-spec-no')} isActive={statusFilter === 'with-spec-no'} />
            <StatCard title="🔴 Overdue" value={stats.overdue} color="#ef4444" onClick={() => setStatusFilter(statusFilter === 'overdue' ? 'all' : 'overdue')} isActive={statusFilter === 'overdue'} />
            <StatCard title="⚠️ Total Errors" value={stats.withDateErrors} color="#f87171" onClick={() => setStatusFilter(statusFilter === 'error' ? 'all' : 'error')} isActive={statusFilter === 'error'} />
          </div>
        )}

        {/* Export Errors Button + Status Filters */}
        {stats && statusCounts && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            marginBottom: '1.5rem',
            flexWrap: 'wrap',
          }}>
            {stats.withDateErrors > 0 && (
              <button
                onClick={exportErrorsToCSV}
                style={{
                  padding: '0.75rem 1.5rem',
                  background: '#dc2626',
                  color: 'white',
                  border: 'none',
                  borderRadius: '0.5rem',
                  cursor: 'pointer',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  whiteSpace: 'nowrap',
                }}
              >
                📥 Export {stats.withDateErrors} Error Records to CSV
              </button>
            )}

            {/* Status filter chips */}
            {(
              [
                { key: 'all',     label: 'All',     count: statusCounts.all,     color: '#374151', activeColor: '#fff', activeBg: '#6366f1',  activeBorder: '#6366f1' },
                { key: 'ok',      label: 'OK',      count: statusCounts.ok,      color: '#374151', activeColor: '#fff', activeBg: '#10b981',  activeBorder: '#10b981' },
                { key: 'overdue', label: 'Overdue', count: statusCounts.overdue, color: '#374151', activeColor: '#fff', activeBg: '#dc2626',  activeBorder: '#dc2626' },
                { key: 'error',   label: 'Error',   count: statusCounts.error,   color: '#374151', activeColor: '#fff', activeBg: '#f59e0b',  activeBorder: '#f59e0b' },
              ] as const
            ).map(({ key, label, count, color, activeColor, activeBg, activeBorder }) => {
              const isActive = statusFilter === key;
              return (
                <button
                  key={key}
                  onClick={() => setStatusFilter(statusFilter === key && key !== 'all' ? 'all' : key)}
                  style={{
                    padding: '0.5rem 1rem',
                    background: isActive ? activeBg : '#fff',
                    border: `1px solid ${isActive ? activeBorder : '#d1d5db'}`,
                    borderRadius: '9999px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    color: isActive ? activeColor : color,
                    fontWeight: isActive ? '600' : '400',
                    fontSize: '0.8rem',
                    transition: 'all 0.15s',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {label}
                  <span style={{
                    padding: '0.1rem 0.45rem',
                    background: isActive ? 'rgba(255,255,255,0.25)' : '#f1f5f9',
                    borderRadius: '9999px',
                    fontSize: '0.75rem',
                    fontWeight: '700',
                    color: isActive ? activeColor : '#4b5563',
                  }}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {/* Search & Filter */}
        {data && data.records.length > 0 && (
          <div style={{
            background: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: '0.75rem',
            padding: '1rem',
            marginBottom: '1.5rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
          }}>
            <input
              type="text"
              placeholder="Search by filename, product code, MFC No, name, or spec..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.75rem 1rem',
                background: '#f9fafb',
                border: '1px solid #e5e7eb',
                borderRadius: '0.5rem',
                color: '#374151',
                fontSize: '0.875rem',
              }}
            />
            <div style={{
              color: '#6b7280',
              fontSize: '0.75rem',
              marginTop: '0.5rem'
            }}>
              Showing {filteredRecords.length} of {data.records.length} records
            </div>
          </div>
        )}

        {/* Data Table */}
        {data && data.records.length > 0 && (
          <div style={{
            background: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: '0.75rem',
            overflow: 'hidden',
            boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
          }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '0.8rem',
              }}>
                <thead>
                  <tr style={{ background: '#f8fafc' }}>
                    <SortableHeader 
                      field="fileName" 
                      label="File Name" 
                      currentField={sortField} 
                      sortDir={sortDir}
                      onSort={handleSort}
                    />
                    <SortableHeader 
                      field="productCode" 
                      label="Product Code" 
                      currentField={sortField} 
                      sortDir={sortDir}
                      onSort={handleSort}
                    />
                    <SortableHeader 
                      field="mfcNo" 
                      label="MFC No" 
                      currentField={sortField} 
                      sortDir={sortDir}
                      onSort={handleSort}
                    />
                    <SortableHeader 
                      field="specificationNo" 
                      label="Specification No" 
                      currentField={sortField} 
                      sortDir={sortDir}
                      onSort={handleSort}
                    />
                    <SortableHeader 
                      field="productName" 
                      label="Product Name" 
                      currentField={sortField} 
                      sortDir={sortDir}
                      onSort={handleSort}
                    />
                    <SortableHeader field="reference" label="Ref" currentField={sortField} sortDir={sortDir} onSort={handleSort} />
                    <SortableHeader field="department" label="Dept" currentField={sortField} sortDir={sortDir} onSort={handleSort} />
                    <SortableHeader field="pageNo" label="Page No" currentField={sortField} sortDir={sortDir} onSort={handleSort} />
                    <SortableHeader field="versionNo" label="Version" currentField={sortField} sortDir={sortDir} onSort={handleSort} />
                    <SortableHeader field="effectiveDate" label="Effective Date" currentField={sortField} sortDir={sortDir} onSort={handleSort} />
                    <SortableHeader field="reviewDate" label="Review Date" currentField={sortField} sortDir={sortDir} onSort={handleSort} />
                    <SortableHeader field="_daysOverdue" label="Days Overdue" currentField={sortField} sortDir={sortDir} onSort={handleSort} />
                    <SortableHeader field="_status" label="Status" currentField={sortField} sortDir={sortDir} onSort={handleSort} />
                    <th style={thStyle}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map((record, idx) => {
                    const hasError = hasRecordError(record);
                    return (
                    <tr key={record._id} style={{
                      borderBottom: '1px solid #f1f5f9',
                      background: hasError
                        ? '#fff5f5'
                        : (idx % 2 === 0 ? '#fff' : '#fafafa'),
                    }}>
                      <td style={{ ...tdStyle, maxWidth: '250px' }}>
                        <span style={{
                          display: 'block',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          color: '#374151',
                        }} title={record.fileName}>
                          {record.fileName}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        {record.productCode ? (
                          <code style={{ color: '#059669', background: '#d1fae5', padding: '0.125rem 0.5rem', borderRadius: '0.25rem', fontSize: '0.75rem' }}>
                            {record.productCode}
                          </code>
                        ) : (
                          <span style={{ color: '#9ca3af' }}>—</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        {record.mfcNo ? (
                          <code style={{ color: '#7c3aed', background: '#ede9fe', padding: '0.125rem 0.5rem', borderRadius: '0.25rem', fontSize: '0.75rem' }}>
                            {record.mfcNo}
                          </code>
                        ) : (
                          <span style={{ color: '#9ca3af' }}>—</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        {record.specificationNo ? (
                          <code style={{ color: '#d97706', background: '#fef3c7', padding: '0.125rem 0.5rem', borderRadius: '0.25rem', fontSize: '0.75rem' }}>{record.specificationNo}</code>
                        ) : (
                          <span style={{ color: '#9ca3af' }}>—</span>
                        )}
                      </td>
                      <td style={{ ...tdStyle, maxWidth: '200px' }}>
                        <span style={{
                          display: 'block',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          color: '#374151',
                        }} title={record.productName || ''}>
                          {record.productName || <span style={{ color: '#9ca3af' }}>—</span>}
                        </span>
                      </td>
                      <td style={tdStyle}>
                        {record.reference || <span style={{ color: '#9ca3af' }}>—</span>}
                      </td>
                      <td style={tdStyle}>
                        {record.department || <span style={{ color: '#9ca3af' }}>—</span>}
                      </td>
                      <td style={tdStyle}>
                        {record.pageNo ? (
                          isValidPageNo(record.pageNo) ? (
                            record.pageNo
                          ) : (
                            <span style={{ color: '#dc2626', fontWeight: '600' }}>⚠️ {record.pageNo}</span>
                          )
                        ) : (
                          <span style={{ color: '#9ca3af' }}>—</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        {record.versionNo || <span style={{ color: '#9ca3af' }}>—</span>}
                      </td>
                      <td style={tdStyle}>
                        {record.effectiveDate ? (
                          record.effectiveDate
                        ) : (
                          <span style={{ color: '#dc2626', fontWeight: '600' }}>⚠️ Missing</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        {record.reviewDate ? (
                          isOverdue(record.reviewDate) ? (
                            <span style={{ color: '#dc2626', fontWeight: '600' }}>🔴 {record.reviewDate}</span>
                          ) : (
                            <span style={{ color: '#059669' }}>{record.reviewDate}</span>
                          )
                        ) : (
                          <span style={{ color: '#dc2626', fontWeight: '600' }}>⚠️ Missing</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        {(() => {
                          const days = getDaysOverdue(record.reviewDate);
                          if (!record.reviewDate) return <span style={{ color: '#9ca3af' }}>—</span>;
                          if (days > 0) {
                            return <span style={{ color: '#dc2626', fontWeight: '600' }}>+{days}</span>;
                          } else if (days > -30) {
                            return <span style={{ color: '#d97706' }}>{days}</span>;
                          } else {
                            return <span style={{ color: '#059669' }}>{days}</span>;
                          }
                        })()}
                      </td>
                      <td style={tdStyle}>
                        {hasError ? (
                          <span style={{
                            padding: '0.25rem 0.5rem',
                            background: '#fee2e2',
                            borderRadius: '0.25rem',
                            color: '#dc2626',
                            fontSize: '0.7rem',
                            fontWeight: '600',
                          }}>{isOverdue(record.reviewDate) ? 'OVERDUE' : 'ERROR'}</span>
                        ) : (
                          <span style={{
                            padding: '0.25rem 0.5rem',
                            background: '#d1fae5',
                            borderRadius: '0.25rem',
                            color: '#059669',
                            fontSize: '0.7rem',
                            fontWeight: '600',
                          }}>OK</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        {isOverdue(record.reviewDate) && record.specificationNo && (
                          <button
                            onClick={() => {
                              const doc: DocumentDueForReview = {
                                fileName: record.fileName,
                                filePath: record.fileName,
                                productCode: record.productCode,
                                productName: record.productName,
                                specificationNo: record.specificationNo,
                                versionNo: record.versionNo,
                                supersedesNo: record.supersedesNo,
                                effectiveDate: record.effectiveDate,
                                reviewDate: record.reviewDate || '',
                                mfcNo: record.mfcNo,
                                daysPastDue: getDaysOverdue(record.reviewDate),
                              };
                              setSelectedDoc(doc);
                              setShowRevisionModal(true);
                              setProcessResult(null);
                            }}
                            style={{
                              padding: '0.25rem 0.75rem',
                              background: '#f59e0b',
                              color: 'white',
                              border: 'none',
                              borderRadius: '0.375rem',
                              cursor: 'pointer',
                              fontSize: '0.7rem',
                              fontWeight: '600',
                            }}
                          >
                            🔧 Revise
                          </button>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
              </div>
            </div>
          </div>
        )}{/* end legacy table modal */}

        {/* Revision Modal */}
        {showRevisionModal && selectedDoc && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 1000,
          }}>
            <div style={{
              background: 'rgba(30, 41, 59, 0.95)',
              backdropFilter: 'blur(10px)',
              borderRadius: '1rem',
              padding: '2rem',
              maxWidth: '700px',
              width: '90%',
              maxHeight: '90vh',
              overflow: 'auto',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            }}>
              {/* Modal Header */}
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                marginBottom: '1.5rem' 
              }}>
                <h2 style={{ 
                  fontSize: '1.5rem', 
                  fontWeight: '700',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  margin: 0,
                  color: '#f8fafc',
                }}>
                  🔔 Document Review Due
                </h2>
                <button
                  onClick={closeRevisionModal}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '1.5rem',
                    cursor: 'pointer',
                    color: '#94a3b8',
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Document Info */}
              <div style={{
                background: 'rgba(15, 23, 42, 0.5)',
                padding: '1rem',
                borderRadius: '0.5rem',
                marginBottom: '1.5rem',
                border: '1px solid rgba(148, 163, 184, 0.1)',
              }}>
                <div style={{ display: 'grid', gap: '0.5rem', color: '#e2e8f0' }}>
                  <div><strong>Specification:</strong> {selectedDoc.specificationNo}</div>
                  <div><strong>Product Code:</strong> {selectedDoc.productCode}</div>
                  <div><strong>Review Date:</strong> {selectedDoc.reviewDate}</div>
                  <div><strong>Days Overdue:</strong> {selectedDoc.daysPastDue}</div>
                </div>
              </div>

              {/* Process Result */}
              {processResult && (
                <div style={{
                  padding: '1rem',
                  borderRadius: '0.5rem',
                  marginBottom: '1.5rem',
                  background: processResult.success 
                    ? 'rgba(34, 197, 94, 0.1)' 
                    : 'rgba(239, 68, 68, 0.1)',
                  border: `1px solid ${processResult.success ? '#22c55e' : '#ef4444'}`,
                }}>
                  {processResult.success ? (
                    <div>
                      <div style={{ fontWeight: '600', marginBottom: '0.5rem', color: '#86efac' }}>
                        ✅ Revision Completed Successfully!
                      </div>
                      <div style={{ fontSize: '0.875rem', color: '#94a3b8' }}>
                        New file: {processResult.newFileName}
                      </div>
                    </div>
                  ) : (
                    <div style={{ color: '#fca5a5' }}>
                      ❌ Error: {processResult.error}
                    </div>
                  )}
                </div>
              )}

              {/* Proposed Changes Table */}
              {!processResult?.success && (
                <>
                  <h3 style={{ marginBottom: '1rem', fontWeight: '600', color: '#f8fafc' }}>
                    Proposed Changes
                  </h3>
                  <div style={{
                    background: 'rgba(15, 23, 42, 0.5)',
                    borderRadius: '0.5rem',
                    overflow: 'hidden',
                    marginBottom: '1.5rem',
                  }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'rgba(51, 65, 85, 0.5)' }}>
                          <th style={{ ...revThStyle, cursor: 'default' }}>Field</th>
                          <th style={{ ...revThStyle, cursor: 'default' }}>Current</th>
                          <th style={{ ...revThStyle, cursor: 'default' }}>New</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const preview = getPreviewUpdates(selectedDoc);
                          const rows = [
                            ['Specification No.', preview.oldSpecNo, preview.newSpecNo],
                            ['Supersedes No.', preview.oldSupersedesNo, preview.newSupersedesNo],
                            ['Version No.', preview.oldVersion, preview.newVersion],
                            ['Effective Date', preview.oldEffectiveDate, preview.newEffectiveDate],
                            ['Review Date', preview.oldReviewDate, preview.newReviewDate],
                          ];
                          return rows.map(([field, old, newVal], idx) => (
                            <tr key={idx} style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.1)' }}>
                              <td style={revTdStyle}>{field}</td>
                              <td style={{ ...revTdStyle, color: '#94a3b8' }}>{old || '-'}</td>
                              <td style={{ ...revTdStyle, color: '#86efac', fontWeight: '600' }}>
                                {newVal}
                              </td>
                            </tr>
                          ));
                        })()}
                      </tbody>
                    </table>
                  </div>

                  {/* Approver Input */}
                  <div style={{ marginBottom: '1.5rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '600', color: '#f8fafc' }}>
                      Approver Name *
                    </label>
                    <input
                      type="text"
                      value={approverName}
                      onChange={(e) => setApproverName(e.target.value)}
                      placeholder="Enter your name"
                      style={{
                        width: '100%',
                        padding: '0.75rem',
                        background: 'rgba(15, 23, 42, 0.5)',
                        border: '1px solid rgba(148, 163, 184, 0.2)',
                        borderRadius: '0.5rem',
                        color: '#e2e8f0',
                        fontSize: '1rem',
                      }}
                    />
                  </div>

                  {/* Action Buttons */}
                  <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                    <button
                      onClick={closeRevisionModal}
                      style={{
                        padding: '0.75rem 1.5rem',
                        background: 'transparent',
                        color: '#94a3b8',
                        border: '1px solid rgba(148, 163, 184, 0.2)',
                        borderRadius: '0.5rem',
                        cursor: 'pointer',
                        fontWeight: '600',
                      }}
                    >
                      ❌ Cancel
                    </button>
                    <button
                      onClick={handleProceedRevision}
                      disabled={processing || !approverName.trim()}
                      style={{
                        padding: '0.75rem 1.5rem',
                        background: processing 
                          ? '#6b7280' 
                          : 'linear-gradient(135deg, #10b981, #059669)',
                        color: 'white',
                        border: 'none',
                        borderRadius: '0.5rem',
                        cursor: processing ? 'not-allowed' : 'pointer',
                        fontWeight: '600',
                      }}
                    >
                      {processing ? '⏳ Processing...' : '✅ Proceed with Revision'}
                    </button>
                  </div>
                </>
              )}

              {/* Close button after success */}
              {processResult?.success && (
                <div style={{ textAlign: 'center' }}>
                  <button
                    onClick={closeRevisionModal}
                    style={{
                      padding: '0.75rem 2rem',
                      background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
                      color: 'white',
                      border: 'none',
                      borderRadius: '0.5rem',
                      cursor: 'pointer',
                      fontWeight: '600',
                    }}
                  >
                    Close
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Styles
const thStyle: React.CSSProperties = {
  padding: '0.75rem 0.5rem',
  textAlign: 'left',
  color: '#6b7280',
  fontWeight: '600',
  whiteSpace: 'nowrap',
  fontSize: '0.75rem',
  borderBottom: '1px solid #e5e7eb',
};

const tdStyle: React.CSSProperties = {
  padding: '0.5rem',
  color: '#374151',
};

// Revision table styles
const revThStyle: React.CSSProperties = {
  padding: '0.75rem 0.5rem',
  textAlign: 'left',
  color: '#6b7280',
  fontWeight: '600',
  whiteSpace: 'nowrap',
  fontSize: '0.75rem',
  cursor: 'pointer',
  userSelect: 'none',
  borderBottom: '1px solid #e5e7eb',
};

const revTdStyle: React.CSSProperties = {
  padding: '0.5rem',
  color: '#374151',
};

// Components
function StatCard({ title, value, color, onClick, isActive }: { title: string; value: number; color: string; onClick?: () => void; isActive?: boolean }) {
  return (
    <div
      onClick={onClick}
      style={{
        background: isActive ? `${color}18` : '#fff',
        borderRadius: '0.75rem',
        padding: '1rem',
        border: `1px solid ${isActive ? `${color}99` : `${color}33`}`,
        cursor: onClick ? 'pointer' : 'default',
        transition: 'all 0.15s',
        transform: isActive ? 'translateY(-1px)' : 'none',
        boxShadow: isActive ? `0 4px 12px ${color}33` : 'none',
      }}
    >
      <div style={{ color: '#6b7280', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
        {title}
      </div>
      <div style={{ color, fontSize: '1.5rem', fontWeight: '700' }}>
        {value}
      </div>
    </div>
  );
}

// ── Multi-part Connected Capsule ─────────────────────────────
function MultiCapsule({
  label,
  items,
  onCapsuleClick,
}: {
  label: string;
  items: { icon: string; count: number; color: string; tooltip?: string; filterKey?: string }[];
  onCapsuleClick?: (filterKey: string, label: string) => void;
}) {
  const visibleItems = items.filter((i) => i.count >= 0);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
      <span style={{
        background: '#d1fae5', color: '#059669',
        padding: '0.2rem 0.5rem', borderRadius: '0.35rem',
        fontSize: '0.65rem', fontWeight: '800',
        textTransform: 'uppercase', letterSpacing: '0.05em',
      }}>
        {label}
      </span>
      <div style={{
        display: 'flex', borderRadius: '999px', overflow: 'hidden',
        fontSize: '0.75rem', fontWeight: '700', color: 'white',
        boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
      }}>
        {visibleItems.map((item, idx) => (
          <div
            key={idx}
            onClick={() => onCapsuleClick?.(item.filterKey || label, item.tooltip || label)}
            style={{
              background: item.color, padding: '0.2rem 0.6rem',
              display: 'flex', alignItems: 'center', gap: '0.25rem',
              borderLeft: idx > 0 ? '1px solid rgba(255,255,255,0.2)' : 'none',
              cursor: onCapsuleClick ? 'pointer' : 'default',
              transition: 'filter 0.15s',
            }}
            title={item.tooltip}
            onMouseEnter={(e) => { if (onCapsuleClick) (e.currentTarget as HTMLElement).style.filter = 'brightness(0.88)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.filter = ''; }}
          >
            <span style={{ fontSize: '0.65rem' }}>{item.icon}</span> {item.count}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Batch Reconciliation Widget ───────────────────────────────
function BatchReconciliationWidget({ data }: { data: BatchReconciliation }) {
  const tiles: { value: number; label: string; sub: string; bg: string }[] = [
    { value: data.mfc3PlusBatches, label: 'MFC 3+ BATCHES',  sub: `(${data.mfc3PlusMfcs} MFCs)`,  bg: '#10b981' },
    { value: data.mfc1to2Batches,  label: 'MFC 1-2 BATCHES', sub: `(${data.mfc1to2Mfcs} MFCs)`,   bg: '#f59e0b' },
    { value: data.noBatchBatches,  label: 'NO BATCH MFCS',   sub: `(${data.noBatchMfcs} MFCs)`,   bg: '#9ca3af' },
    { value: data.specialBatches,  label: 'PLACEBO/MEDIA',   sub: `(${data.specialMfcs} MFCs)`,   bg: '#ec4899' },
  ];

  const tileStyle = (bg: string): React.CSSProperties => ({
    background: bg,
    borderRadius: '0.65rem',
    padding: '0.8rem 1.1rem',
    minWidth: '105px',
    textAlign: 'center',
    color: '#fff',
    flexShrink: 0,
  });

  const opStyle: React.CSSProperties = {
    color: '#9ca3af',
    fontSize: '1.25rem',
    fontWeight: '300',
    flexShrink: 0,
    lineHeight: 1,
  };

  return (
    <div style={{
      background: '#f5f3ff',
      borderRadius: '0.9rem',
      border: '1px solid #ede9fe',
      padding: '1.1rem 1.5rem',
      boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1rem' }}>
        <span style={{
          width: '30px', height: '30px',
          background: '#7c3aed',
          borderRadius: '0.4rem',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '0.9rem',
        }}>📊</span>
        <span style={{ fontWeight: '700', fontSize: '0.95rem', color: '#1e1b4b' }}>
          Batch Reconciliation
        </span>
      </div>

      {/* Tiles row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>

        {/* Total */}
        <div style={tileStyle('#10b981')}>
          <div style={{ fontSize: '1.7rem', fontWeight: '800', lineHeight: 1 }}>
            {data.totalBatches.toLocaleString()}
          </div>
          <div style={{ fontSize: '0.6rem', fontWeight: '700', letterSpacing: '0.07em', marginTop: '0.3rem', opacity: 0.92 }}>
            TOTAL BATCHES
          </div>
        </div>

        {/* = then each tile with + between */}
        {tiles.map((tile, i) => (
          <React.Fragment key={i}>
            <span style={opStyle}>{i === 0 ? '=' : '+'}</span>
            <div style={tileStyle(tile.bg)}>
              <div style={{ fontSize: '1.7rem', fontWeight: '800', lineHeight: 1 }}>
                {tile.value.toLocaleString()}
              </div>
              <div style={{ fontSize: '0.58rem', fontWeight: '700', letterSpacing: '0.06em', marginTop: '0.25rem', opacity: 0.92 }}>
                {tile.label}
              </div>
              <div style={{ fontSize: '0.58rem', opacity: 0.82, marginTop: '0.1rem' }}>
                {tile.sub}
              </div>
            </div>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

// ── Spec Status Badge ─────────────────────────────────────────
function SpecBadge({ status, days }: { status: 'found' | 'near_expiry' | 'error' | 'missing'; days?: number | null }) {
  const cfg = {
    found:       { bg: '#d1fae5', color: '#059669', label: 'Found' },
    near_expiry: { bg: '#fef3c7', color: '#d97706', label: days != null ? `~${days}d` : 'Near Expiry' },
    error:       { bg: '#fee2e2', color: '#dc2626', label: 'Error' },
    missing:     { bg: '#f1f5f9', color: '#94a3b8', label: 'Missing' },
  }[status];
  return (
    <span style={{
      background: cfg.bg, color: cfg.color,
      padding: '0.15rem 0.5rem', borderRadius: '999px',
      fontSize: '0.65rem', fontWeight: '700',
      whiteSpace: 'nowrap',
    }}>{cfg.label}</span>
  );
}

// ── File type badges ──────────────────────────────────────────
function FileBadge({ type, found }: { type: 'DOCX' | 'PDF'; found: boolean }) {
  return (
    <span style={{
      background: found ? '#dbeafe' : '#fee2e2',
      color: found ? '#1d4ed8' : '#dc2626',
      border: `1px solid ${found ? '#bfdbfe' : '#fecaca'}`,
      padding: '0.1rem 0.4rem', borderRadius: '0.25rem',
      fontSize: '0.62rem', fontWeight: '700',
    }}>{type} {found ? '✓' : '✗'}</span>
  );
}

// ── Batch Row (innermost level) ───────────────────────────────
interface BatchDetailRow {
  batchNumber: string;
  productCode: string;
  specStatus: 'found' | 'near_expiry' | 'error' | 'missing';
  specDocxFound: boolean;
  specPdfFound: boolean;
  reviewDate: string | null;
  daysUntilExpiry: number | null;
  specErrorReason: string | null;
}

function BatchLevelRow({ batch, idx }: { batch: BatchDetailRow; idx: number }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: '0.75rem',
      padding: '0.35rem 0.75rem',
      background: idx % 2 === 0 ? '#f8fafc' : '#fff',
      borderBottom: '1px solid #f1f5f9',
      fontSize: '0.75rem',
    }}>
      <span style={{ color: '#94a3b8', fontSize: '0.65rem', minWidth: 22, textAlign: 'right' }}>{idx + 1}</span>
      <span style={{
        fontFamily: 'monospace', fontWeight: '600', color: '#374151',
        background: '#eff6ff', padding: '0.1rem 0.45rem',
        borderRadius: '0.25rem', fontSize: '0.72rem',
      }}>{batch.batchNumber}</span>
      <SpecBadge status={batch.specStatus} days={batch.daysUntilExpiry} />
      <FileBadge type="DOCX" found={batch.specDocxFound} />
      <FileBadge type="PDF" found={batch.specPdfFound} />
      {batch.reviewDate && (
        <span style={{ color: '#6b7280', fontSize: '0.62rem' }}>Rev: {batch.reviewDate}</span>
      )}
      {batch.specErrorReason && (
        <span style={{ color: '#dc2626', fontSize: '0.62rem', flex: 1 }} title={batch.specErrorReason}>
          ⚠ {batch.specErrorReason.length > 60 ? batch.specErrorReason.slice(0, 57) + '…' : batch.specErrorReason}
        </span>
      )}
    </div>
  );
}

// ── Product Code Row (middle level) ──────────────────────────
interface ProductCodeRow {
  productCode: string;
  productName: string;
  mfcNo: string | null;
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
}

function ProductCodeLevelRow({ product, accentColor }: { product: ProductCodeRow; accentColor: string }) {
  const [expanded, setExpanded] = React.useState(false);
  const [batches, setBatches] = React.useState<BatchDetailRow[] | null>(null);
  const [loading, setLoading] = React.useState(false);

  const toggleExpand = async () => {
    const next = !expanded;
    setExpanded(next);
    if (next && batches === null) {
      setLoading(true);
      try {
        const res = await fetch(`/api/mfc-dashboard/batches?productCode=${encodeURIComponent(product.productCode)}`);
        const json = await res.json();
        setBatches(json.success ? json.batches : []);
      } catch {
        setBatches([]);
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div style={{ borderBottom: '1px solid #f1f5f9' }}>
      {/* Product Code header row */}
      <div
        onClick={product.batchCount > 0 ? toggleExpand : undefined}
        style={{
          display: 'flex', alignItems: 'center', gap: '0.6rem',
          padding: '0.45rem 0.75rem 0.45rem 2rem',
          background: expanded ? '#f0f9ff' : '#fafafa',
          cursor: product.batchCount > 0 ? 'pointer' : 'default',
          transition: 'background 0.15s',
        }}
        onMouseEnter={(e) => { if (product.batchCount > 0) (e.currentTarget as HTMLElement).style.background = '#e0f2fe'; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = expanded ? '#f0f9ff' : '#fafafa'; }}
      >
        {/* Expand arrow */}
        <span style={{ color: '#94a3b8', fontSize: '0.65rem', minWidth: 14, transition: 'transform 0.2s', transform: expanded ? 'rotate(90deg)' : 'none', display: 'inline-block' }}>
          {product.batchCount > 0 ? '▶' : '·'}
        </span>

        {/* Product code */}
        <span style={{
          fontFamily: 'monospace', fontWeight: '700', color: accentColor,
          background: `${accentColor}18`, padding: '0.1rem 0.45rem',
          borderRadius: '0.25rem', fontSize: '0.72rem', minWidth: 70,
        }}>{product.productCode}</span>

        {/* Product name */}
        <span style={{
          color: '#374151', fontSize: '0.75rem', flex: 1,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }} title={product.productName}>{product.productName || '—'}</span>

        {/* Batch count pill */}
        <span style={{
          background: product.batchCount > 0 ? '#d1fae5' : '#f1f5f9',
          color: product.batchCount > 0 ? '#065f46' : '#94a3b8',
          padding: '0.1rem 0.5rem', borderRadius: '999px',
          fontSize: '0.65rem', fontWeight: '700', whiteSpace: 'nowrap',
        }}>{product.batchCount} batch{product.batchCount !== 1 ? 'es' : ''}</span>

        {/* PM badge */}
        <span style={{
          background: product.productMasterFound ? '#d1fae5' : '#fee2e2',
          color: product.productMasterFound ? '#059669' : '#dc2626',
          padding: '0.1rem 0.4rem', borderRadius: '0.25rem',
          fontSize: '0.62rem', fontWeight: '700',
        }}>PM {product.productMasterFound ? '✓' : '✗'}</span>

        {/* Effective Batch */}
        <span style={{
          background: product.effectiveBatchNoFound ? '#dbeafe' : '#fee2e2',
          color: product.effectiveBatchNoFound ? '#1d4ed8' : '#dc2626',
          padding: '0.1rem 0.4rem', borderRadius: '0.25rem',
          fontSize: '0.62rem', fontWeight: '700', whiteSpace: 'nowrap',
        }} title={product.effectiveBatchNo || undefined}>
          Eff {product.effectiveBatchNoFound ? '✓' : '✗'}
        </span>

        {/* Spec status */}
        <SpecBadge status={product.specStatus} days={product.daysUntilExpiry} />

        {/* Docx / PDF */}
        <FileBadge type="DOCX" found={product.specDocxFound} />
        <FileBadge type="PDF" found={product.specPdfFound} />
      </div>

      {/* Batch sub-rows */}
      {expanded && (
        <div style={{ borderLeft: `3px solid ${accentColor}40`, marginLeft: '2.5rem' }}>
          {loading ? (
            <div style={{ padding: '0.6rem 1rem', color: '#94a3b8', fontSize: '0.75rem' }}>Loading batches…</div>
          ) : batches && batches.length === 0 ? (
            <div style={{ padding: '0.6rem 1rem', color: '#94a3b8', fontSize: '0.75rem' }}>No batches found</div>
          ) : batches ? (
            batches.map((b, i) => <BatchLevelRow key={b.batchNumber} batch={b} idx={i} />)
          ) : null}
        </div>
      )}
    </div>
  );
}

// ── MFC Row (top level within a section) ─────────────────────
interface MfcRowProps {
  mfc: MfcCapsule;
  accentColor: string;
  onCapsuleClick?: (filterKey: string, label: string) => void;
}

function MfcRow({ mfc, accentColor, onCapsuleClick }: MfcRowProps) {
  const [expanded, setExpanded] = React.useState(false);
  const [products, setProducts] = React.useState<ProductCodeRow[] | null>(null);
  const [loading, setLoading] = React.useState(false);

  const toggleExpand = async () => {
    const next = !expanded;
    setExpanded(next);
    if (next && products === null) {
      setLoading(true);
      try {
        const res = await fetch(`/api/mfc-dashboard/products?mfcNo=${encodeURIComponent(mfc.mfcNo)}`);
        const json = await res.json();
        setProducts(json.success ? json.products : []);
      } catch {
        setProducts([]);
      } finally {
        setLoading(false);
      }
    }
  };

  const specStatus = mfc.mfcFileStatus === 'available' ? 'found'
    : mfc.mfcFileStatus === 'near_expiry' ? 'near_expiry'
    : mfc.mfcFileStatus === 'error' ? 'error'
    : 'missing';

  return (
    <div style={{ borderBottom: '1px solid #f1f5f9' }}>
      {/* MFC header row */}
      <div
        onClick={toggleExpand}
        style={{
          display: 'flex', alignItems: 'center', gap: '0.75rem',
          padding: '0.55rem 0.75rem',
          background: expanded ? '#f0fdf4' : '#fff',
          cursor: 'pointer', transition: 'background 0.15s',
        }}
        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = expanded ? '#dcfce7' : '#f8fafc'; }}
        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = expanded ? '#f0fdf4' : '#fff'; }}
      >
        {/* Expand arrow */}
        <span style={{
          color: accentColor, fontSize: '0.7rem', minWidth: 16,
          transform: expanded ? 'rotate(90deg)' : 'none',
          display: 'inline-block', transition: 'transform 0.2s',
          fontWeight: '700',
        }}>▶</span>

        {/* MFC code */}
        <span style={{
          fontFamily: 'monospace', fontWeight: '800', color: accentColor,
          background: `${accentColor}15`, padding: '0.15rem 0.6rem',
          borderRadius: '0.35rem', fontSize: '0.78rem', minWidth: 80,
        }}>{mfc.mfcNo}</span>

        {/* Product name */}
        <span style={{
          color: '#111827', fontWeight: '600', fontSize: '0.8rem', flex: 1,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }} title={mfc.productName}>{mfc.productName || '—'}</span>

        {/* Batch count */}
        <span style={{
          background: mfc.batchCount > 0 ? '#d1fae5' : '#f1f5f9',
          color: mfc.batchCount > 0 ? '#065f46' : '#94a3b8',
          padding: '0.2rem 0.65rem', borderRadius: '999px',
          fontSize: '0.7rem', fontWeight: '700', whiteSpace: 'nowrap',
        }}>📦 {mfc.batchCount} batches</span>

        {/* Product codes */}
        {mfc.pmProductCode && (
          <span style={{
            background: '#eff6ff', color: '#3b82f6',
            padding: '0.15rem 0.5rem', borderRadius: '0.25rem',
            fontSize: '0.65rem', fontWeight: '600', whiteSpace: 'nowrap',
            maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis',
          }} title={mfc.pmProductCode}>🎯 {mfc.pmProductCode}</span>
        )}

        {/* PM badge */}
        <span style={{
          background: mfc.productMasterFound ? '#d1fae5' : '#fee2e2',
          color: mfc.productMasterFound ? '#059669' : '#dc2626',
          padding: '0.15rem 0.5rem', borderRadius: '0.25rem',
          fontSize: '0.65rem', fontWeight: '700',
        }}>PM {mfc.productMasterFound ? '✓' : '✗'}</span>

        {/* Effective Batch */}
        <span style={{
          background: mfc.effectiveBatchNoFound ? '#dbeafe' : '#fee2e2',
          color: mfc.effectiveBatchNoFound ? '#1d4ed8' : '#dc2626',
          padding: '0.15rem 0.5rem', borderRadius: '0.25rem',
          fontSize: '0.65rem', fontWeight: '700',
        }}>Eff {mfc.effectiveBatchNoFound ? '✓' : '✗'}</span>

        {/* Spec status */}
        <SpecBadge status={specStatus} days={mfc.daysUntilExpiry} />

        {/* Docx/PDF */}
        <FileBadge type="DOCX" found={mfc.docxFileFound} />
      </div>

      {/* Product code sub-rows */}
      {expanded && (
        <div style={{ borderLeft: `3px solid ${accentColor}55`, marginLeft: '1rem' }}>
          {/* Sub-header */}
          <div style={{
            display: 'flex', gap: '0.5rem', padding: '0.3rem 0.75rem 0.3rem 2rem',
            background: '#f8fafc', borderBottom: '1px solid #e5e7eb',
            fontSize: '0.62rem', fontWeight: '700', color: '#6b7280',
            textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>
            <span style={{ minWidth: 14 }}></span>
            <span style={{ minWidth: 70 }}>Code</span>
            <span style={{ flex: 1 }}>Name</span>
            <span style={{ minWidth: 70 }}>Batches</span>
            <span style={{ minWidth: 50 }}>PM</span>
            <span style={{ minWidth: 50 }}>Eff</span>
            <span style={{ minWidth: 60 }}>Spec</span>
            <span style={{ minWidth: 70 }}>Files</span>
          </div>
          {loading ? (
            <div style={{ padding: '0.75rem 1rem', color: '#94a3b8', fontSize: '0.75rem' }}>Loading products…</div>
          ) : products && products.length === 0 ? (
            <div style={{ padding: '0.75rem 1rem', color: '#94a3b8', fontSize: '0.75rem' }}>No product codes found</div>
          ) : products ? (
            products.map((p) => <ProductCodeLevelRow key={p.productCode} product={p} accentColor={accentColor} />)
          ) : null}
        </div>
      )}
    </div>
  );
}

// ── MFC Dashboard Section ─────────────────────────────────────
function MfcDashboardSection({
  title,
  subtitle,
  icon,
  accentColor,
  borderColor,
  bgColor,
  data,
  onCapsuleClick,
}: {
  title: string;
  subtitle?: string;
  icon: string;
  accentColor: string;
  borderColor: string;
  bgColor: string;
  data: DashboardSection;
  onCapsuleClick?: (filterKey: string, label: string) => void;
}) {
  const [mfcListExpanded, setMfcListExpanded] = React.useState(false);
  const [searchMfc, setSearchMfc] = React.useState('');

  if (data.totalMfcs === 0) return null;

  const clickable = !!onCapsuleClick;

  const filteredMfcs = data.mfcs.filter(m =>
    !searchMfc ||
    m.mfcNo.toLowerCase().includes(searchMfc.toLowerCase()) ||
    m.productName.toLowerCase().includes(searchMfc.toLowerCase()) ||
    m.pmProductCode.toLowerCase().includes(searchMfc.toLowerCase())
  );

  return (
    <div style={{
      background: '#fff', border: `1px solid ${borderColor}`,
      borderRadius: '0.75rem',
      boxShadow: '0 1px 3px rgba(0,0,0,0.05)', width: '100%',
    }}>
      {/* ── Summary header (existing capsule row) ── */}
      <div style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'center',
        padding: '1rem', gap: '1.5rem',
        borderBottom: mfcListExpanded ? `1px solid ${borderColor}` : 'none',
        borderRadius: mfcListExpanded ? '0.75rem 0.75rem 0 0' : '0.75rem',
      }}>
        {/* Left: Title + expand toggle */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', width: '240px', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '1.25rem' }}>{icon}</span>
            <span style={{ fontWeight: '800', fontSize: '0.95rem', color: '#111827' }}>{title}</span>
            <span
              onClick={() => onCapsuleClick?.('all', title)}
              style={{
                background: bgColor, color: accentColor,
                padding: '0.15rem 0.5rem', borderRadius: '0.25rem',
                fontSize: '0.65rem', fontWeight: '700',
                cursor: clickable ? 'pointer' : 'default',
              }}
            >Primary</span>
          </div>
          {subtitle && (
            <div style={{ fontSize: '0.75rem', color: '#6b7280', paddingLeft: '1.75rem' }}>
              {subtitle}
            </div>
          )}
          {/* Expand MFCs button */}
          <button
            onClick={() => setMfcListExpanded(v => !v)}
            style={{
              marginTop: '0.4rem', marginLeft: '1.75rem',
              background: mfcListExpanded ? accentColor : bgColor,
              color: mfcListExpanded ? '#fff' : accentColor,
              border: `1px solid ${borderColor}`,
              borderRadius: '0.35rem', padding: '0.25rem 0.65rem',
              fontSize: '0.68rem', fontWeight: '700', cursor: 'pointer',
              display: 'flex', alignItems: 'center', gap: '0.3rem',
              width: 'fit-content',
            }}
          >
            <span style={{ display: 'inline-block', transform: mfcListExpanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.2s' }}>▶</span>
            {mfcListExpanded ? `Hide MFCs (${data.totalMfcs})` : `Show MFCs (${data.totalMfcs})`}
          </button>
        </div>

        {/* Middle: batch/product count pills */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flexShrink: 0 }}>
          <div
            style={{
              background: '#10b981', color: 'white', borderRadius: '999px',
              padding: '0.25rem 0.8rem', fontSize: '0.8rem', fontWeight: '700',
              display: 'flex', alignItems: 'center', gap: '0.35rem',
              boxShadow: '0 1px 2px #10b98155',
              cursor: clickable ? 'pointer' : 'default',
            }}
            onClick={() => onCapsuleClick?.('all', 'All Batches')}
            onMouseEnter={(e) => { if (clickable) (e.currentTarget as HTMLElement).style.filter = 'brightness(0.88)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.filter = ''; }}
          >
            <span>📦</span> {data.totalBatches} Batches
          </div>
          <div
            style={{
              background: '#10b981', color: 'white', borderRadius: '999px',
              padding: '0.25rem 0.8rem', fontSize: '0.8rem', fontWeight: '700',
              display: 'flex', alignItems: 'center', gap: '0.35rem',
              boxShadow: '0 1px 2px #10b98155',
              cursor: clickable ? 'pointer' : 'default',
            }}
            onClick={() => onCapsuleClick?.('product-codes', 'Product Codes')}
            onMouseEnter={(e) => { if (clickable) (e.currentTarget as HTMLElement).style.filter = 'brightness(0.88)'; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.filter = ''; }}
          >
            <span>🎯</span> {data.totalProductCodes} Product Code
          </div>
        </div>

        {/* Right: capsule badges */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1.25rem', flex: 1 }}>
          <MultiCapsule
            label="PM"
            onCapsuleClick={onCapsuleClick}
            items={[
              { icon: '✓', count: data.productMasterFound, color: '#10b981', tooltip: 'Product Master Found', filterKey: 'pm-found' },
              { icon: '✗', count: data.productMasterMissing, color: '#ef4444', tooltip: 'Product Master Missing', filterKey: 'pm-missing' },
            ]}
          />
          <MultiCapsule
            label="Effective Batch"
            onCapsuleClick={onCapsuleClick}
            items={[
              { icon: '✓', count: data.effectiveBatchNoFound, color: '#10b981', tooltip: 'Effective Batch Found', filterKey: 'batch-found' },
              { icon: '✗', count: data.effectiveBatchNoMissing, color: '#ef4444', tooltip: 'Effective Batch Missing', filterKey: 'batch-missing' },
            ]}
          />
          <MultiCapsule
            label="Spec"
            onCapsuleClick={onCapsuleClick}
            items={[
              {
                icon: '🟢',
                count: (data.docxSpecFound + data.docxSpecError + data.docxSpecNearExpiry),
                color: '#10b981',
                tooltip: 'Available (Found + Error + Near Expiry)',
                filterKey: 'spec-available',
              },
              { icon: '🔴', count: data.docxSpecMissing, color: '#ef4444', tooltip: 'Missing', filterKey: 'spec-missing' },
            ]}
          />
          <MultiCapsule
            label="Spec (Available split)"
            onCapsuleClick={onCapsuleClick}
            items={[
              ...(data.docxSpecFound > 0 ? [{ icon: '✓', count: data.docxSpecFound, color: '#10b981', tooltip: 'Found', filterKey: 'spec-found' }] : []),
              ...(data.docxSpecError > 0 ? [{ icon: '⚠️', count: data.docxSpecError, color: '#f97316', tooltip: 'Error', filterKey: 'spec-error' }] : []),
              ...(data.docxSpecNearExpiry > 0 ? [{ icon: '⏳', count: data.docxSpecNearExpiry, color: '#f59e0b', tooltip: 'Near Expiry (<= 30 days)', filterKey: 'spec-near-expiry' }] : []),
            ]}
          />
          <MultiCapsule
            label="Spec DOCX"
            onCapsuleClick={onCapsuleClick}
            items={[
              { icon: '✓', count: data.specDocxFound, color: '#10b981', tooltip: 'Spec DOCX Found', filterKey: 'spec-docx-found' },
              { icon: '✗', count: data.specDocxMissing, color: '#ef4444', tooltip: 'Spec DOCX Missing', filterKey: 'spec-docx-missing' },
            ]}
          />
          <MultiCapsule
            label="Spec PDF"
            onCapsuleClick={onCapsuleClick}
            items={[
              { icon: '✓', count: data.specPdfFound, color: '#10b981', tooltip: 'Spec PDF Found', filterKey: 'spec-pdf-found' },
              { icon: '✗', count: data.specPdfMissing, color: '#ef4444', tooltip: 'Spec PDF Missing', filterKey: 'spec-pdf-missing' },
            ]}
          />
        </div>
      </div>

      {/* ── Expandable MFC list ── */}
      {mfcListExpanded && (
        <div>
          {/* Search bar */}
          <div style={{ padding: '0.6rem 1rem', borderBottom: '1px solid #f1f5f9', background: '#fafafa' }}>
            <input
              type="text"
              placeholder={`Search ${data.totalMfcs} MFCs by code, name, or product code…`}
              value={searchMfc}
              onChange={e => setSearchMfc(e.target.value)}
              style={{
                width: '100%', padding: '0.4rem 0.8rem',
                border: '1px solid #e5e7eb', borderRadius: '0.5rem',
                fontSize: '0.8rem', color: '#374151', background: '#fff',
                outline: 'none', boxSizing: 'border-box',
              }}
            />
          </div>

          {/* Column header */}
          <div style={{
            display: 'flex', gap: '0.75rem', padding: '0.3rem 0.75rem',
            background: '#f8fafc', borderBottom: '1px solid #e5e7eb',
            fontSize: '0.62rem', fontWeight: '700', color: '#6b7280',
            textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>
            <span style={{ minWidth: 16 }}></span>
            <span style={{ minWidth: 80 }}>MFC No</span>
            <span style={{ flex: 1 }}>Product Name</span>
            <span style={{ minWidth: 90 }}>Batches</span>
            <span style={{ minWidth: 130 }}>Product Codes</span>
            <span style={{ minWidth: 50 }}>PM</span>
            <span style={{ minWidth: 50 }}>Eff</span>
            <span style={{ minWidth: 70 }}>Spec</span>
            <span style={{ minWidth: 50 }}>DOCX</span>
          </div>

          {/* MFC rows */}
          <div style={{ maxHeight: '600px', overflowY: 'auto' }}>
            {filteredMfcs.length === 0 ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.8rem' }}>
                No MFCs match your search.
              </div>
            ) : (
              filteredMfcs.map(mfc => (
                <MfcRow key={mfc.mfcNo} mfc={mfc} accentColor={accentColor} onCapsuleClick={onCapsuleClick} />
              ))
            )}
          </div>

          {/* Footer count */}
          {searchMfc && (
            <div style={{
              padding: '0.4rem 1rem', borderTop: '1px solid #f1f5f9',
              fontSize: '0.72rem', color: '#6b7280', background: '#fafafa',
              borderRadius: '0 0 0.75rem 0.75rem',
            }}>
              Showing {filteredMfcs.length} of {data.totalMfcs} MFCs
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SortableHeader({
  field,
  label,
  currentField,
  sortDir,
  onSort
}: {
  field: SortField;
  label: string;
  currentField: SortField | null;
  sortDir: 'asc' | 'desc' | null;
  onSort: (field: SortField) => void;
}) {
  const isActive = currentField === field;
  const indicator = isActive && sortDir ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ' ↕';
  return (
    <th
      style={{
        ...thStyle,
        cursor: 'pointer',
        userSelect: 'none',
        background: isActive ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
        color: isActive ? '#e2e8f0' : '#94a3b8',
      }}
      onClick={() => onSort(field)}
    >
      {label}<span style={{ opacity: isActive ? 1 : 0.35, fontSize: '0.7rem' }}>{indicator}</span>
    </th>
  );
}
