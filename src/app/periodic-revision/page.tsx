'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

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

type TabType = 'due' | 'logs';
type DueSortField = 'fileName' | 'productCode' | 'specificationNo' | 'reviewDate' | 'daysPastDue';
type LogSortField = 'revisedAt' | 'fileName' | 'productCode' | 'previousSpecNo' | 'newSpecNo' | 'revisedBy';

export default function PeriodicRevisionPage() {
  // State
  const [activeTab, setActiveTab] = useState<TabType>('due');
  const [loading, setLoading] = useState(true);
  const [dueDocuments, setDueDocuments] = useState<DocumentDueForReview[]>([]);
  const [revisionLogs, setRevisionLogs] = useState<RevisionLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  
  // Search state
  const [searchTerm, setSearchTerm] = useState('');
  
  // Sorting state
  const [dueSortField, setDueSortField] = useState<DueSortField>('daysPastDue');
  const [dueSortDir, setDueSortDir] = useState<'asc' | 'desc'>('desc');
  const [logSortField, setLogSortField] = useState<LogSortField>('revisedAt');
  const [logSortDir, setLogSortDir] = useState<'asc' | 'desc'>('desc');
  
  // Bulk revision state
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [selectedDocs, setSelectedDocs] = useState<Set<string>>(new Set());
  
  // Modal state
  const [selectedDoc, setSelectedDoc] = useState<DocumentDueForReview | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [approverName, setApproverName] = useState('');
  const [processResult, setProcessResult] = useState<{
    success: boolean;
    updates?: RevisionUpdates;
    newFileName?: string;
    error?: string;
  } | null>(null);

  // Load data
  useEffect(() => {
    if (activeTab === 'due') {
      loadDueDocuments();
    } else {
      loadRevisionLogs();
    }
  }, [activeTab]);

  async function loadDueDocuments() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/revision-check');
      const data = await response.json();
      
      if (data.success) {
        setDueDocuments(data.dueForReview);
      } else {
        setError(data.error || 'Failed to load documents');
      }
    } catch (err) {
      setError('Failed to fetch due documents');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function loadRevisionLogs() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/revision-process?limit=100');
      const data = await response.json();
      
      if (data.success) {
        setRevisionLogs(data.logs);
      } else {
        setError(data.error || 'Failed to load logs');
      }
    } catch (err) {
      setError('Failed to fetch revision logs');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  function openRevisionModal(doc: DocumentDueForReview) {
    setSelectedDoc(doc);
    setShowModal(true);
    setProcessResult(null);
    setApproverName('');
  }

  function closeModal() {
    setShowModal(false);
    setSelectedDoc(null);
    setProcessResult(null);
  }

  async function handleProceedRevision() {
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
        // Refresh the list
        loadDueDocuments();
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
  }

  function logAsPending() {
    // For now, just close the modal
    // In a full implementation, this would create a pending log entry
    closeModal();
  }

  // Bulk revision handler
  async function handleReviseAll() {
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
    loadDueDocuments();
  }

  // Toggle document selection
  function toggleDocSelection(fileName: string) {
    const newSelected = new Set(selectedDocs);
    if (newSelected.has(fileName)) {
      newSelected.delete(fileName);
    } else {
      newSelected.add(fileName);
    }
    setSelectedDocs(newSelected);
  }

  // Select all / deselect all
  function toggleSelectAll() {
    if (selectedDocs.size === filteredDueDocuments.length) {
      setSelectedDocs(new Set());
    } else {
      setSelectedDocs(new Set(filteredDueDocuments.map(d => d.fileName)));
    }
  }

  // Sorting functions
  function handleDueSort(field: DueSortField) {
    if (dueSortField === field) {
      setDueSortDir(dueSortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setDueSortField(field);
      setDueSortDir('asc');
    }
  }

  function handleLogSort(field: LogSortField) {
    if (logSortField === field) {
      setLogSortDir(logSortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setLogSortField(field);
      setLogSortDir('asc');
    }
  }

  // Filter documents by search term
  const filteredDueDocuments = dueDocuments.filter(doc => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      doc.fileName?.toLowerCase().includes(term) ||
      doc.productCode?.toLowerCase().includes(term) ||
      doc.productName?.toLowerCase().includes(term) ||
      doc.specificationNo?.toLowerCase().includes(term)
    );
  });

  const filteredRevisionLogs = revisionLogs.filter(log => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      log.fileName?.toLowerCase().includes(term) ||
      log.productCode?.toLowerCase().includes(term) ||
      log.productName?.toLowerCase().includes(term) ||
      log.previousSpecNo?.toLowerCase().includes(term) ||
      log.newSpecNo?.toLowerCase().includes(term) ||
      log.revisedBy?.toLowerCase().includes(term)
    );
  });

  // Get sorted documents with proper numeric handling
  const sortedDueDocuments = [...filteredDueDocuments].sort((a, b) => {
    let aVal: any = a[dueSortField];
    let bVal: any = b[dueSortField];

    // Handle numeric fields
    if (dueSortField === 'daysPastDue') {
      aVal = Number(aVal) || 0;
      bVal = Number(bVal) || 0;
      return dueSortDir === 'asc' ? aVal - bVal : bVal - aVal;
    }

    // Handle date fields
    if (dueSortField === 'reviewDate') {
      const aDate = new Date(aVal || 0).getTime();
      const bDate = new Date(bVal || 0).getTime();
      return dueSortDir === 'asc' ? aDate - bDate : bDate - aDate;
    }

    // Handle string fields
    const cmp = String(aVal || '').localeCompare(String(bVal || ''));
    return dueSortDir === 'asc' ? cmp : -cmp;
  });

  const sortedRevisionLogs = [...filteredRevisionLogs].sort((a, b) => {
    let aVal: any = a[logSortField];
    let bVal: any = b[logSortField];

    // Handle date fields
    if (logSortField === 'revisedAt') {
      const aDate = new Date(aVal || 0).getTime();
      const bDate = new Date(bVal || 0).getTime();
      return logSortDir === 'asc' ? aDate - bDate : bDate - aDate;
    }

    // Handle string fields
    const cmp = String(aVal || '').localeCompare(String(bVal || ''));
    return logSortDir === 'asc' ? cmp : -cmp;
  });

  // Calculate preview updates
  function getPreviewUpdates(doc: DocumentDueForReview): RevisionUpdates {
    const currentSpecNo = doc.specificationNo || '';
    const currentVersion = doc.versionNo || '1.0';
    
    // Simple increment logic for preview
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
  }

  return (
    <div style={{ 
      minHeight: '100vh', 
      background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
      color: '#e2e8f0',
      padding: '2rem',
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    }}>
      <div style={{ maxWidth: '1600px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center',
          marginBottom: '2rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}>
          <div>
            <h1 style={{ 
              fontSize: '2rem', 
              fontWeight: '700',
              background: 'linear-gradient(135deg, #10b981, #3b82f6)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              marginBottom: '0.5rem',
              margin: 0,
            }}>
              🔔 Periodic Revision Management
            </h1>
            <p style={{ color: '#94a3b8', marginTop: '0.5rem' }}>
              Manage document reviews and periodic revisions
            </p>
          </div>
          <Link 
            href="/docx-data"
            style={{
              padding: '0.75rem 1.5rem',
              background: 'rgba(30, 41, 59, 0.5)',
              color: '#94a3b8',
              borderRadius: '0.5rem',
              textDecoration: 'none',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              fontWeight: '600',
            }}
          >
            ← Back to Documents
          </Link>
        </div>

        {/* Tabs */}
        <div style={{ 
          display: 'flex', 
          gap: '1rem',
          marginBottom: '1.5rem',
          borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
          paddingBottom: '1rem'
        }}>
          <button
            onClick={() => setActiveTab('due')}
            style={{
              padding: '0.75rem 1.5rem',
              background: activeTab === 'due' 
                ? 'linear-gradient(135deg, #3b82f6, #8b5cf6)' 
                : 'transparent',
              color: activeTab === 'due' ? 'white' : '#94a3b8',
              borderRadius: '0.5rem',
              border: activeTab === 'due' ? 'none' : '1px solid rgba(148, 163, 184, 0.2)',
              cursor: 'pointer',
              fontWeight: activeTab === 'due' ? '600' : 'normal',
            }}
          >
            📋 Documents Due ({dueDocuments.length})
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            style={{
              padding: '0.75rem 1.5rem',
              background: activeTab === 'logs' 
                ? 'linear-gradient(135deg, #3b82f6, #8b5cf6)' 
                : 'transparent',
              color: activeTab === 'logs' ? 'white' : '#94a3b8',
              borderRadius: '0.5rem',
              border: activeTab === 'logs' ? 'none' : '1px solid rgba(148, 163, 184, 0.2)',
              cursor: 'pointer',
              fontWeight: activeTab === 'logs' ? '600' : 'normal',
            }}
          >
            📜 Revision History ({revisionLogs.length})
          </button>
        </div>

        {/* Search Bar and Actions */}
        <div style={{
          background: 'rgba(30, 41, 59, 0.5)',
          borderRadius: '0.75rem',
          padding: '1rem',
          marginBottom: '1.5rem',
          display: 'flex',
          gap: '1rem',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}>
          <input
            type="text"
            placeholder="🔍 Search by document, product code, specification..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              flex: 1,
              minWidth: '250px',
              padding: '0.75rem 1rem',
              background: 'rgba(15, 23, 42, 0.5)',
              border: '1px solid rgba(148, 163, 184, 0.2)',
              borderRadius: '0.5rem',
              color: '#f8fafc',
              fontSize: '0.875rem',
            }}
          />
          {activeTab === 'due' && filteredDueDocuments.length > 0 && (
            <>
              <button
                onClick={toggleSelectAll}
                style={{
                  padding: '0.75rem 1rem',
                  background: 'rgba(59, 130, 246, 0.1)',
                  border: '1px solid rgba(59, 130, 246, 0.3)',
                  borderRadius: '0.5rem',
                  color: '#60a5fa',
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
                  padding: '0.75rem 1.5rem',
                  background: selectedDocs.size === 0 || bulkProcessing
                    ? '#6b7280'
                    : 'linear-gradient(135deg, #10b981, #059669)',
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
          <div style={{ color: '#64748b', fontSize: '0.75rem', marginLeft: 'auto' }}>
            {activeTab === 'due' 
              ? `Showing ${filteredDueDocuments.length} of ${dueDocuments.length} documents`
              : `Showing ${filteredRevisionLogs.length} of ${revisionLogs.length} logs`}
          </div>
        </div>

        {/* Error display */}
        {error && (
          <div style={{
            padding: '1rem',
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '0.75rem',
            marginBottom: '1rem',
            color: '#fca5a5',
          }}>
            ❌ {error}
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div style={{ textAlign: 'center', padding: '3rem' }}>
            <div style={{
              width: '48px',
              height: '48px',
              border: '4px solid rgba(16, 185, 129, 0.3)',
              borderTopColor: '#10b981',
              borderRadius: '50%',
              margin: '0 auto 1rem',
              animation: 'spin 1s linear infinite',
            }} />
            <p style={{ color: '#94a3b8' }}>Loading...</p>
          </div>
        )}

        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

        {/* Due Documents Tab */}
        {!loading && activeTab === 'due' && (
          <div>
            {dueDocuments.length === 0 ? (
              <div style={{
                textAlign: 'center',
                padding: '3rem',
                background: 'rgba(30, 41, 59, 0.5)',
                borderRadius: '0.75rem',
              }}>
                <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>✅</div>
                <p style={{ fontSize: '1.25rem', color: '#f8fafc' }}>No documents due for review!</p>
                <p style={{ color: '#94a3b8' }}>All documents are up to date.</p>
              </div>
            ) : (
              <div style={{
                background: 'rgba(30, 41, 59, 0.5)',
                borderRadius: '0.75rem',
                overflow: 'hidden',
              }}>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                    <thead>
                      <tr style={{ background: 'rgba(15, 23, 42, 0.7)' }}>
                        <th style={thStyle}>
                          <input
                            type="checkbox"
                            checked={selectedDocs.size === filteredDueDocuments.length && filteredDueDocuments.length > 0}
                            onChange={toggleSelectAll}
                            style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                          />
                        </th>
                        <SortableHeader 
                          label="Document" 
                          field="fileName"
                          currentField={dueSortField}
                          sortDir={dueSortDir}
                          onSort={handleDueSort}
                        />
                        <SortableHeader 
                          label="Product Code" 
                          field="productCode"
                          currentField={dueSortField}
                          sortDir={dueSortDir}
                          onSort={handleDueSort}
                        />
                        <SortableHeader 
                          label="Specification" 
                          field="specificationNo"
                          currentField={dueSortField}
                          sortDir={dueSortDir}
                          onSort={handleDueSort}
                        />
                        <SortableHeader 
                          label="Review Date" 
                          field="reviewDate"
                          currentField={dueSortField}
                          sortDir={dueSortDir}
                          onSort={handleDueSort}
                        />
                        <SortableHeader 
                          label="Days Overdue" 
                          field="daysPastDue"
                          currentField={dueSortField}
                          sortDir={dueSortDir}
                          onSort={handleDueSort}
                        />
                        <th style={thStyle}>Action</th>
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
                          <td style={tdStyle}>
                            <input
                              type="checkbox"
                              checked={selectedDocs.has(doc.fileName)}
                              onChange={() => toggleDocSelection(doc.fileName)}
                              style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                            />
                          </td>
                          <td style={tdStyle}>
                            <div style={{ fontWeight: '600', color: '#f8fafc', marginBottom: '0.25rem' }}>
                              {doc.fileName}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                              {doc.productName}
                            </div>
                          </td>
                          <td style={tdStyle}>
                            <code style={{ 
                              padding: '0.5rem 0.75rem',
                              background: 'rgba(59, 130, 246, 0.15)',
                              borderRadius: '0.375rem',
                              fontSize: '0.95rem',
                              color: '#60a5fa',
                              fontWeight: '600',
                              letterSpacing: '0.025em',
                            }}>
                              {doc.productCode || '-'}
                            </code>
                          </td>
                          <td style={tdStyle}>
                            <div style={{ color: '#f8fafc' }}>{doc.specificationNo || '-'}</div>
                            <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                              v{doc.versionNo || '?'}
                            </div>
                          </td>
                          <td style={tdStyle}>{doc.reviewDate}</td>
                          <td style={tdStyle}>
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
                          <td style={tdStyle}>
                            <button
                              onClick={() => openRevisionModal(doc)}
                              style={{
                                padding: '0.5rem 1rem',
                                background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
                                color: 'white',
                                border: 'none',
                                borderRadius: '0.375rem',
                                cursor: 'pointer',
                                fontWeight: '600',
                                fontSize: '0.875rem',
                              }}
                            >
                              📝 Revise
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Revision Logs Tab */}
        {!loading && activeTab === 'logs' && (
          <div style={{
            background: 'rgba(30, 41, 59, 0.5)',
            borderRadius: '0.75rem',
            overflow: 'hidden',
          }}>
            {revisionLogs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
                <p>No revision logs found.</p>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                  <thead>
                    <tr style={{ background: 'rgba(15, 23, 42, 0.7)' }}>
                      <SortableHeader 
                        label="Date" 
                        field="revisedAt"
                        currentField={logSortField}
                        sortDir={logSortDir}
                        onSort={handleLogSort}
                      />
                      <SortableHeader 
                        label="Document" 
                        field="fileName"
                        currentField={logSortField}
                        sortDir={logSortDir}
                        onSort={handleLogSort}
                      />
                      <SortableHeader 
                        label="Product" 
                        field="productCode"
                        currentField={logSortField}
                        sortDir={logSortDir}
                        onSort={handleLogSort}
                      />
                      <SortableHeader 
                        label="Previous" 
                        field="previousSpecNo"
                        currentField={logSortField}
                        sortDir={logSortDir}
                        onSort={handleLogSort}
                      />
                      <SortableHeader 
                        label="New" 
                        field="newSpecNo"
                        currentField={logSortField}
                        sortDir={logSortDir}
                        onSort={handleLogSort}
                      />
                      <SortableHeader 
                        label="Revised By" 
                        field="revisedBy"
                        currentField={logSortField}
                        sortDir={logSortDir}
                        onSort={handleLogSort}
                      />
                      <th style={thStyle}>Status</th>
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
                        <td style={tdStyle}>
                          {new Date(log.revisedAt).toLocaleDateString()}
                        </td>
                        <td style={tdStyle}>{log.fileName}</td>
                        <td style={tdStyle}>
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
                        <td style={tdStyle}>
                          <div style={{ color: '#f8fafc' }}>{log.previousSpecNo}</div>
                          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                            v{log.previousVersion}
                          </div>
                        </td>
                        <td style={tdStyle}>
                          <div style={{ color: '#86efac', fontWeight: '600' }}>{log.newSpecNo}</div>
                          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                            v{log.newVersion}
                          </div>
                        </td>
                        <td style={tdStyle}>{log.revisedBy}</td>
                        <td style={tdStyle}>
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
              </div>
            )}
          </div>
        )}

        {/* Revision Modal */}
        {showModal && selectedDoc && (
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
                  onClick={closeModal}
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
                <div style={{ display: 'grid', gap: '0.5rem' }}>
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
                          <th style={{ ...thStyle, textAlign: 'left' }}>Field</th>
                          <th style={{ ...thStyle, textAlign: 'left' }}>Current</th>
                          <th style={{ ...thStyle, textAlign: 'left' }}>New</th>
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
                              <td style={tdStyle}>{field}</td>
                              <td style={{ ...tdStyle, color: '#94a3b8' }}>{old || '-'}</td>
                              <td style={{ ...tdStyle, color: '#86efac', fontWeight: '600' }}>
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
                      onClick={logAsPending}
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
                    onClick={closeModal}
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

// Sortable Header Component
function SortableHeader<T extends string>({ 
  label, 
  field, 
  currentField, 
  sortDir, 
  onSort 
}: { 
  label: string; 
  field: T; 
  currentField: T;
  sortDir: 'asc' | 'desc';
  onSort: (field: T) => void;
}) {
  return (
    <th 
      onClick={() => onSort(field)}
      style={{
        ...thStyle,
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
        {label}
        <span style={{ opacity: currentField === field ? 1 : 0.3 }}>
          {currentField === field && sortDir === 'asc' ? '↑' : '↓'}
        </span>
      </div>
    </th>
  );
}

// Styles
const thStyle: React.CSSProperties = {
  padding: '0.75rem 0.5rem',
  textAlign: 'left',
  color: '#94a3b8',
  fontWeight: '600',
  whiteSpace: 'nowrap',
  fontSize: '0.75rem',
};

const tdStyle: React.CSSProperties = {
  padding: '0.75rem 0.5rem',
  color: '#e2e8f0',
};
