'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

interface MfcEntry {
  masterCardNo: string;
  productCode: string;
  productName: string;
  specification: string;
  foundInDocx: boolean;
  docxFiles: string[];
}

interface DocxMfcData {
  fileName: string;
  mfrNo: string | null;
  productCode: string | null;
  productName: string | null;
  specificationNo: string | null;
}

interface ComparisonSummary {
  totalMfcInDatabase: number;
  totalDocxFiles: number;
  mfcFoundInDocx: number;
  mfcNotFoundInDocx: number;
  docxOnlyMfcs: number;
}

interface ComparisonResult {
  success: boolean;
  mode: string;
  cached: boolean;
  summary: ComparisonSummary;
  databaseMfcs: MfcEntry[];
  docxOnlyMfcs: DocxMfcData[];
  docxFiles: DocxMfcData[];
  error?: string;
}

type FilterType = 'all' | 'found' | 'missing' | 'docx-only';
type ParseMode = 'fast' | 'full';

export default function MfcComparisonPage() {
  const [data, setData] = useState<ComparisonResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterType>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [parseMode, setParseMode] = useState<ParseMode>('fast');

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async (mode: ParseMode = parseMode, refresh: boolean = false) => {
    setLoading(true);
    setError(null);
    try {
      const url = `/api/mfc-comparison?mode=${mode}${refresh ? '&refresh=true' : ''}`;
      const response = await fetch(url);
      const result = await response.json();
      
      if (result.success) {
        setData(result);
      } else {
        setError(result.error || 'Failed to load comparison data');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleModeChange = (mode: ParseMode) => {
    setParseMode(mode);
    loadData(mode, true);
  };

  const getFilteredData = () => {
    if (!data) return { dbEntries: [], docxOnly: [] };

    let dbEntries = data.databaseMfcs;
    let docxOnly = data.docxOnlyMfcs;

    // Apply filter
    switch (filter) {
      case 'found':
        dbEntries = dbEntries.filter(e => e.foundInDocx);
        docxOnly = [];
        break;
      case 'missing':
        dbEntries = dbEntries.filter(e => !e.foundInDocx);
        docxOnly = [];
        break;
      case 'docx-only':
        dbEntries = [];
        break;
      default:
        break;
    }

    // Apply search
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      dbEntries = dbEntries.filter(e => 
        e.masterCardNo.toLowerCase().includes(term) ||
        e.productCode.toLowerCase().includes(term) ||
        e.productName.toLowerCase().includes(term)
      );
      docxOnly = docxOnly.filter(e => 
        e.mfrNo?.toLowerCase().includes(term) ||
        e.productCode?.toLowerCase().includes(term) ||
        e.fileName.toLowerCase().includes(term)
      );
    }

    return { dbEntries, docxOnly };
  };

  const { dbEntries, docxOnly } = getFilteredData();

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
              MFC/MFR Comparison
            </h1>
            <p style={{ color: '#6b7280', marginTop: '0.5rem' }}>
              Compare Master Formula Card codes between Database and DOCX files
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: '0.25rem', marginRight: '1rem' }}>
              <button
                onClick={() => handleModeChange('fast')}
                disabled={loading}
                style={{
                  padding: '0.5rem 0.75rem',
                  background: parseMode === 'fast' ? '#10b981' : '#f1f5f9',
                  color: parseMode === 'fast' ? 'white' : '#6b7280',
                  border: parseMode === 'fast' ? 'none' : '1px solid #e5e7eb',
                  borderRadius: '0.375rem 0 0 0.375rem',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  fontSize: '0.75rem',
                  fontWeight: '500',
                }}
                title="Fast mode: Extract from filenames only (instant)"
              >
                ⚡ Fast
              </button>
              <button
                onClick={() => handleModeChange('full')}
                disabled={loading}
                style={{
                  padding: '0.5rem 0.75rem',
                  background: parseMode === 'full' ? '#10b981' : '#f1f5f9',
                  color: parseMode === 'full' ? 'white' : '#6b7280',
                  border: parseMode === 'full' ? 'none' : '1px solid #e5e7eb',
                  borderRadius: '0 0.375rem 0.375rem 0',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  fontSize: '0.75rem',
                  fontWeight: '500',
                }}
                title="Full mode: Parse all DOCX files for accurate data (slow)"
              >
                📄 Full Parse
              </button>
            </div>
            <button 
              onClick={() => loadData(parseMode, true)}
              disabled={loading}
              style={{
                padding: '0.75rem 1.5rem',
                background: loading ? '#9ca3af' : '#6366f1',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: loading ? 'not-allowed' : 'pointer',
                fontWeight: '600',
                transition: 'all 0.2s',
              }}
            >
              {loading ? 'Loading...' : '🔄 Refresh'}
            </button>
          </div>
        </div>

        {/* Error Display */}
        {error && (
          <div style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '0.75rem',
            padding: '1rem',
            marginBottom: '1.5rem',
            color: '#ef4444',
          }}>
            {error}
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div style={{
            textAlign: 'center',
            padding: '4rem',
            color: '#6b7280',
          }}>
            <div style={{
              width: '48px',
              height: '48px',
              border: '4px solid #e0e7ff',
              borderTopColor: '#6366f1',
              borderRadius: '50%',
              margin: '0 auto 1rem',
              animation: 'spin 1s linear infinite',
            }} />
            <p>Loading comparison data... This may take a moment while parsing DOCX files.</p>
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          </div>
        )}

        {/* Summary Cards */}
        {data && !loading && (
          <>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '1rem',
              marginBottom: '2rem',
            }}>
              <SummaryCard 
                title="Total in Database" 
                value={data.summary.totalMfcInDatabase} 
                color="#6366f1" bgColor="#e0e7ff" borderColor="#c7d2fe" textColor="#4338ca"
              />
              <SummaryCard 
                title="Found in DOCX" 
                value={data.summary.mfcFoundInDocx} 
                color="#10b981" bgColor="#d1fae5" borderColor="#6ee7b7" textColor="#047857"
              />
              <SummaryCard 
                title="Missing from DOCX" 
                value={data.summary.mfcNotFoundInDocx} 
                color="#ef4444" bgColor="#fee2e2" borderColor="#fca5a5" textColor="#b91c1c"
              />
              <SummaryCard 
                title="DOCX Only (Not in DB)" 
                value={data.summary.docxOnlyMfcs} 
                color="#f59e0b" bgColor="#fef3c7" borderColor="#fcd34d" textColor="#b45309"
              />
              <SummaryCard 
                title="Total DOCX Files" 
                value={data.summary.totalDocxFiles} 
                color="#8b5cf6" bgColor="#ede9fe" borderColor="#c4b5fd" textColor="#6d28d9"
              />
            </div>

            {/* Filters and Search */}
            <div style={{
              background: '#fff',
              border: '1px solid #e5e7eb',
              borderRadius: '0.75rem',
              padding: '1rem 1.5rem',
              marginBottom: '1.5rem',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '1rem',
              alignItems: 'center',
              boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
            }}>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {(['all', 'found', 'missing', 'docx-only'] as FilterType[]).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    style={{
                      padding: '0.625rem 1.25rem',
                      background: filter === f ? '#7c3aed' : 'transparent',
                      color: filter === f ? 'white' : '#6b7280',
                      border: filter === f ? 'none' : '1px solid #e5e7eb',
                      borderRadius: '0.5rem',
                      cursor: 'pointer',
                      fontSize: '0.875rem',
                      fontWeight: filter === f ? '600' : 'normal',
                      transition: 'all 0.2s',
                    }}
                  >
                    {f === 'all' && 'All'}
                    {f === 'found' && 'Found in DOCX'}
                    {f === 'missing' && 'Missing from DOCX'}
                    {f === 'docx-only' && 'DOCX Only'}
                  </button>
                ))}
              </div>
              <input
                type="text"
                placeholder="Search by MFC, Product Code, or Name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: '250px',
                  padding: '0.75rem 1rem',
                  background: '#f9fafb',
                  border: '1px solid #e5e7eb',
                  borderRadius: '0.5rem',
                  color: '#374151',
                  fontSize: '0.875rem',
                }}
              />
            </div>

            {/* Database MFCs Table */}
            {(filter !== 'docx-only') && dbEntries.length > 0 && (
              <div style={{
                background: '#fff',
                border: '1px solid #e5e7eb',
                borderRadius: '0.75rem',
                overflow: 'hidden',
                marginBottom: '2rem',
                boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
              }}>
                <div style={{
                  padding: '1rem 1.5rem',
                  borderBottom: '1px solid #f1f5f9',
                }}>
                  <h2 style={{ color: '#1e1b4b', margin: 0, fontSize: '1.25rem' }}>
                    MFCs in Master Formula ({dbEntries.length})
                  </h2>
                </div>
                <div style={{ overflowX: 'auto', maxHeight: '600px', overflowY: 'auto' }}>
                  <table style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '0.875rem',
                  }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', position: 'sticky', top: 0, zIndex: 1 }}>
                        <th style={thStyle}>MFC/MFR No.</th>
                        <th style={thStyle}>Product Code</th>
                        <th style={thStyle}>Product Name</th>
                        <th style={thStyle}>Specification</th>
                        <th style={thStyle}>Status</th>
                        <th style={thStyle}>Found in DOCX File(s)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dbEntries.map((entry, idx) => (
                        <tr key={idx} style={{
                          borderBottom: '1px solid #f1f5f9',
                          background: idx % 2 === 0 ? 'transparent' : '#f8fafc',
                        }}>
                          <td style={tdStyle}>
                            <code style={{ 
                              padding: '0.25rem 0.5rem',
                              background: '#eff6ff',
                              borderRadius: '0.25rem',
                              fontSize: '0.85rem',
                              color: '#3b82f6',
                              fontWeight: '600',
                            }}>{entry.masterCardNo}</code>
                          </td>
                          <td style={tdStyle}>{entry.productCode}</td>
                          <td style={tdStyle}>
                            <div style={{ fontWeight: '500', color: '#1e293b' }}>{entry.productName}</div>
                          </td>
                          <td style={tdStyle}>{entry.specification}</td>
                          <td style={tdStyle}>
                            <span style={{
                              padding: '0.25rem 0.75rem',
                              borderRadius: '9999px',
                              fontSize: '0.75rem',
                              fontWeight: '600',
                              background: entry.foundInDocx ? '#d1fae5' : '#fee2e2',
                              color: entry.foundInDocx ? '#059669' : '#dc2626',
                            }}>
                              {entry.foundInDocx ? 'Found' : 'Missing'}
                            </span>
                          </td>
                          <td style={tdStyle}>
                            {entry.docxFiles.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                                {entry.docxFiles.slice(0, 3).map((file, fidx) => (
                                  <span key={fidx} style={{
                                    padding: '0.125rem 0.5rem',
                                    background: '#eff6ff',
                                    border: '1px solid #bfdbfe',
                                    borderRadius: '0.25rem',
                                    fontSize: '0.75rem',
                                    color: '#2563eb',
                                    maxWidth: '200px',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }} title={file}>
                                    {file}
                                  </span>
                                ))}
                                {entry.docxFiles.length > 3 && (
                                  <span style={{
                                    padding: '0.125rem 0.5rem',
                                    background: '#f1f5f9',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '0.25rem',
                                    fontSize: '0.75rem',
                                    color: '#475569',
                                  }}>
                                    +{entry.docxFiles.length - 3} more
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* DOCX Only MFCs Table */}
            {(filter === 'all' || filter === 'docx-only') && docxOnly.length > 0 && (
              <div style={{
                background: '#fff',
                border: '1px solid #e5e7eb',
                borderRadius: '0.75rem',
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
              }}>
                <div style={{
                  padding: '1rem 1.5rem',
                  borderBottom: '1px solid #f1f5f9',
                }}>
                  <h2 style={{ color: '#b45309', margin: 0, fontSize: '1.25rem' }}>
                    MFCs Found Only in DOCX (Not in Database) ({docxOnly.length})
                  </h2>
                </div>
                <div style={{ overflowX: 'auto', maxHeight: '600px', overflowY: 'auto' }}>
                  <table style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '0.875rem',
                  }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', position: 'sticky', top: 0, zIndex: 1 }}>
                        <th style={thStyle}>MFC/MFR No.</th>
                        <th style={thStyle}>Product Code</th>
                        <th style={thStyle}>Specification No.</th>
                        <th style={thStyle}>File Name</th>
                      </tr>
                    </thead>
                    <tbody>
                      {docxOnly.map((entry, idx) => (
                        <tr key={idx} style={{
                          borderBottom: '1px solid #f1f5f9',
                          background: idx % 2 === 0 ? 'transparent' : '#f8fafc',
                        }}>
                          <td style={tdStyle}>
                            <code style={{ 
                              padding: '0.25rem 0.5rem',
                              background: '#fffbeb',
                              borderRadius: '0.25rem',
                              fontSize: '0.85rem',
                              color: '#d97706',
                              fontWeight: '600',
                            }}>{entry.mfrNo || '—'}</code>
                          </td>
                          <td style={tdStyle}>{entry.productCode || '—'}</td>
                          <td style={tdStyle}>{entry.specificationNo || '—'}</td>
                          <td style={tdStyle}>
                            <span style={{
                              padding: '0.125rem 0.5rem',
                              background: '#fef3c7',
                              border: '1px solid #fde68a',
                              borderRadius: '0.25rem',
                              fontSize: '0.75rem',
                              color: '#b45309',
                            }}>
                              {entry.fileName}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Empty State */}
            {dbEntries.length === 0 && docxOnly.length === 0 && (
              <div style={{
                textAlign: 'center',
                padding: '4rem',
                color: '#6b7280',
              }}>
                <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🔍</div>
                <p>No results found matching your criteria.</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Styles
const thStyle: React.CSSProperties = {
  padding: '0.75rem 1rem',
  textAlign: 'left',
  color: '#475569',
  fontWeight: '600',
  whiteSpace: 'nowrap',
  borderBottom: '1px solid #e2e8f0',
};

const tdStyle: React.CSSProperties = {
  padding: '0.75rem 1rem',
  color: '#334155',
};

// Summary Card Component
function SummaryCard({ title, value, color, bgColor, borderColor, textColor }: { title: string; value: number; color: string; bgColor: string; borderColor: string; textColor: string }) {
  return (
    <div style={{
      background: bgColor,
      border: `1px solid ${borderColor}`,
      borderRadius: '0.5rem',
      padding: '1rem',
    }}>
      <div style={{ color: color, fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: '600', letterSpacing: '0.05em' }}>
        {title}
      </div>
      <div style={{ 
        color: textColor, 
        fontSize: '1.5rem', 
        fontWeight: '700',
        marginTop: '0.25rem',
      }}>
        {value}
      </div>
    </div>
  );
}
