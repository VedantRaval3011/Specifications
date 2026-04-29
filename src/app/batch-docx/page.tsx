'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';

interface EnrichedProduct {
  srNo: number;
  productCode: string;
  productName: string;
  mfcCode: string;
  mfcName: string;
  bprProductCode: string;
  brandGeneric: string;
  remark: string;
  testType: string;
  versionNo: number;
  isMaster: boolean;
  status: 'green' | 'yellow' | 'red';
  hasExistingSpec: boolean;
}

interface MfcGroup {
  mfcCode: string;
  count: number;
  products: EnrichedProduct[];
}

interface BatchDataResponse {
  success: boolean;
  batchNo: string;
  masterProductCode: string | null;
  products: EnrichedProduct[];
  mfcGroups: MfcGroup[];
  stats: {
    total: number;
    withSpec: number;
    withoutSpec: number;
    mfcCount: number;
  };
}

interface GenerationResult {
  success: boolean;
  mode: string;
  totalRequested: number;
  generated: number;
  failed: number;
  generatedFiles: string[];
  errors: { productCode: string; error: string }[];
}

export default function BatchDocxPage() {
  // State
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<BatchDataResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Selection / Generation State
  const [selectedProducts, setSelectedProducts] = useState<Set<string>>(new Set());
  const [parentFileName, setParentFileName] = useState<string>('');
  const [availableFiles, setAvailableFiles] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [generationResult, setGenerationResult] = useState<GenerationResult | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);

  // Sorting & Filtering State
  const [selectedMfc, setSelectedMfc] = useState<string>('all'); // existing Top-level filter
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [activeFilter, setActiveFilter] = useState<string | null>(null);

  useEffect(() => {
    loadData();
    loadAvailableFiles();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/batch-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get-batch-data' })
      });
      const result = await res.json();
      if (result.success) {
        setData(result);
      } else {
        setError(result.error || 'Failed to load data');
      }
    } catch (err) {
      setError('Failed to connect to server');
    } finally {
      setLoading(false);
    }
  };

  const loadAvailableFiles = async () => {
    try {
      const res = await fetch('/api/files');
      
      if (!res.ok) {
        console.error('Failed to fetch files');
        return;
      }
      
      const result = await res.json();
      if (result.success) {
        setAvailableFiles(
          result.files
            .map((f: { name: string }) => f.name)
            .filter((name: string) => name.toLowerCase().endsWith('.docx'))
        );
      }
    } catch (err) {
      console.error('Failed to load files:', err);
    }
  };

  // Combined Searching, Filtering, and Sorting logic
  const filteredProducts = useMemo(() => {
    if (!data?.products) return [];
    
    let result = [...data.products];

    // 1. Top-level MFC Dropdown Filter
    if (selectedMfc !== 'all') {
      if (selectedMfc === 'NO_MFC') result = result.filter(p => !p.mfcCode);
      else result = result.filter(p => p.mfcCode === selectedMfc);
    }

    // 2. Column-level Text Filters
    Object.keys(filters).forEach(key => {
      const filterVal = filters[key].toLowerCase();
      if (filterVal) {
        result = result.filter(p => {
          // Special handling for merged columns logic if needed, but usually search on field
          // For 'mfcName', check mfcName OR productName
          if (key === 'mfcName') {
              const val1 = (p.mfcName || '').toLowerCase();
              const val2 = (p.productName || '').toLowerCase();
              return val1.includes(filterVal) || val2.includes(filterVal);
          }
          const val = String((p as any)[key] || '').toLowerCase();
          return val.includes(filterVal);
        });
      }
    });

    // 3. Sorting
    if (sortConfig) {
      result.sort((a, b) => {
        const aVal = (a as any)[sortConfig.key] || '';
        const bVal = (b as any)[sortConfig.key] || '';
        
        let comparison = 0;
        if (typeof aVal === 'string' && typeof bVal === 'string') {
           comparison = aVal.localeCompare(bVal);
        } else {
           if (aVal < bVal) comparison = -1;
           if (aVal > bVal) comparison = 1;
        }
        
        return sortConfig.direction === 'asc' ? comparison : -comparison;
      });
    }

    return result;
  }, [data?.products, selectedMfc, filters, sortConfig]);

  // Select all visible products
  const handleSelectAll = () => {
    if (selectedProducts.size === filteredProducts.length) {
      setSelectedProducts(new Set());
    } else {
      setSelectedProducts(new Set(filteredProducts.map(p => p.productCode)));
    }
  };

  // Toggle single product selection
  const toggleProduct = (productCode: string) => {
    const newSet = new Set(selectedProducts);
    if (newSet.has(productCode)) {
      newSet.delete(productCode);
    } else {
      newSet.add(productCode);
    }
    setSelectedProducts(newSet);
  };

  // Generate DOCX files
  const handleGenerate = async (mode: 'selected' | 'all' | 'by-mfc') => {
    // Parent file is optional now (auto-detected)

    let productsToGenerate: EnrichedProduct[] = [];
    
    if (mode === 'selected') {
      productsToGenerate = filteredProducts.filter(p => selectedProducts.has(p.productCode));
    } else if (mode === 'by-mfc') {
      productsToGenerate = filteredProducts;
    } else {
      productsToGenerate = data?.products || [];
    }

    // Exclude master product from generation
    productsToGenerate = productsToGenerate.filter(p => !p.isMaster);

    if (productsToGenerate.length === 0) {
      alert('No products selected for generation (master product is excluded)');
      return;
    }

    setGenerating(true);
    setError(null);

    try {
      const res = await fetch('/api/batch-docx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          parentFileName,
          mode,
          products: productsToGenerate.map(p => ({
            productCode: p.productCode,
            productName: p.productName,
            mfcCode: p.mfcCode
          }))
        })
      });

      const result = await res.json();
      setGenerationResult(result);
      setShowResultModal(true);

      if (result.success) {
        // Reload data to reflect new versions
        await loadData();
        setSelectedProducts(new Set());
      }
    } catch (err) {
      setError('Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  // Get status color
  const getStatusColor = (status: 'green' | 'yellow' | 'red') => {
    switch (status) {
      case 'green': return '#10b981';
      case 'yellow': return '#f59e0b';
      case 'red': return '#ef4444';
    }
  };

  // Get unique MFC codes for filter
  const mfcOptions = useMemo(() => {
    if (!data?.mfcGroups) return [];
    return data.mfcGroups.map(g => ({
      value: g.mfcCode,
      label: g.mfcCode === 'NO_MFC' ? 'No MFC' : g.mfcCode,
      count: g.count
    }));
  }, [data?.mfcGroups]);

  // Helper to scroll to master product
  const scrollToMaster = (testType: string) => {
    // Find master for this test type in the full data
    const master = data?.products.find(p => p.testType === testType && p.isMaster);
    if (master) {
      const el = document.getElementById(`row-${master.productCode}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Highlight effect
        el.style.transition = 'background 0.5s';
        const originalBg = el.style.background;
        el.style.background = 'rgba(59, 130, 246, 0.3)';
        setTimeout(() => {
          el.style.background = originalBg;
        }, 1500);
      } else {
        alert('Master product row not found in current view.');
      }
    } else {
      alert('No master product found for this Test Type.');
    }
  };

  // Helper to calculate row spans
  const getRowSpan = (index: number) => {
    const current = filteredProducts[index];
    
    // If previous row has same MFC, span is 0 (don't render key cols)
    if (index > 0 && filteredProducts[index - 1].mfcCode === current.mfcCode) {
      return 0;
    }
    
    // Count forward
    let span = 1;
    for (let i = index + 1; i < filteredProducts.length; i++) {
        if (filteredProducts[i].mfcCode === current.mfcCode) {
            span++;
        } else {
            break;
        }
    }
    return span;
  };

  // Sorting Handler
  const handleSort = (key: string) => {
    setSortConfig(current => {
      if (current?.key === key) {
        return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'asc' };
    });
  };

  // Filter Handler
  const toggleFilter = (key: string) => {
    setActiveFilter(current => current === key ? null : key);
  };

  const updateFilter = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  // Render Header Column Helper
  const renderHeader = (label: string, fieldKey: string, width?: string, isSortable = true, isFilterable = true) => {
    return (
      <th style={{ padding: '0.75rem 0.5rem', textAlign: 'left', color: '#94a3b8', fontWeight: '600', minWidth: width }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div 
             onClick={() => isSortable && handleSort(fieldKey)}
             style={{ 
               cursor: isSortable ? 'pointer' : 'default', 
               display: 'flex', 
               alignItems: 'center',
               userSelect: 'none',
               flex: 1
             }}
          >
            {label}
            {sortConfig?.key === fieldKey && (
              <span style={{ marginLeft: '0.25rem', fontSize: '0.75rem' }}>
                {sortConfig.direction === 'asc' ? '▲' : '▼'}
              </span>
            )}
          </div>
          
          {isFilterable && (
            <button
              onClick={(e) => { e.stopPropagation(); toggleFilter(fieldKey); }}
              style={{
                background: filters[fieldKey] ? 'rgba(59, 130, 246, 0.3)' : 'transparent',
                border: 'none',
                cursor: 'pointer',
                padding: '0.25rem',
                borderRadius: '4px',
                color: filters[fieldKey] ? '#60a5fa' : '#64748b',
                transition: 'all 0.2s'
              }}
              title="Filter"
            >
              🔍
            </button>
          )}
        </div>
        
        {/* Expanded Filter Input */}
        {activeFilter === fieldKey && (
          <div style={{ marginTop: '0.5rem' }}>
            <input
              autoFocus
              type="text"
              placeholder={`Search ${label}...`}
              value={filters[fieldKey] || ''}
              onChange={(e) => updateFilter(fieldKey, e.target.value)}
              style={{
                width: '100%',
                padding: '0.35rem',
                borderRadius: '0.25rem',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(15, 23, 42, 0.8)',
                color: '#fff',
                fontSize: '0.75rem',
                outline: 'none'
              }}
            />
          </div>
        )}
      </th>
    );
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
      padding: '1.5rem',
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    }}>
      <div style={{ maxWidth: '1600px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
        }}>
          <div>
            <Link href="/docx-data" style={{
              color: '#94a3b8',
              textDecoration: 'none',
              fontSize: '0.875rem',
              display: 'block',
              marginBottom: '0.5rem',
            }}>
              ← Back to DOCX Data
            </Link>
            <h1 style={{
              color: '#f8fafc',
              fontSize: '1.75rem',
              fontWeight: '700',
              margin: 0,
              background: 'linear-gradient(135deg, #10b981, #3b82f6)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}>
              Batch DOCX Generation
            </h1>
          </div>
          <button
            onClick={loadData}
            disabled={loading}
            style={{
              padding: '0.5rem 1rem',
              background: 'rgba(255,255,255,0.1)',
              color: '#f8fafc',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: '0.5rem',
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            🔄 Refresh
          </button>
        </div>

        {/* Controls Bar */}
        <div style={{
          display: 'flex',
          gap: '1rem',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          alignItems: 'center',
          background: 'rgba(30, 41, 59, 0.5)',
          padding: '1rem',
          borderRadius: '0.75rem',
          border: '1px solid rgba(148, 163, 184, 0.2)',
        }}>
          {/* Parent File Selector */}
          <div style={{ flex: '1', minWidth: '250px' }}>
            <label style={{ color: '#94a3b8', fontSize: '0.75rem', display: 'block', marginBottom: '0.25rem' }}>
              Master Template (Optional - Auto-detects)
            </label>
            <select
              value={parentFileName}
              onChange={(e) => setParentFileName(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem',
                background: 'rgba(15, 23, 42, 0.8)',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                borderRadius: '0.5rem',
                color: '#f8fafc',
                fontSize: '0.875rem',
              }}
            >
              <option value="">-- Auto-detect from Batch --</option>
              {availableFiles.map((file) => (
                <option key={file} value={file}>{file}</option>
              ))}
            </select>
          </div>

          {/* MFC Filter */}
          <div style={{ minWidth: '200px' }}>
            <label style={{ color: '#94a3b8', fontSize: '0.75rem', display: 'block', marginBottom: '0.25rem' }}>
              Filter by MFC
            </label>
            <select
              value={selectedMfc}
              onChange={(e) => setSelectedMfc(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem',
                background: 'rgba(15, 23, 42, 0.8)',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                borderRadius: '0.5rem',
                color: '#f8fafc',
                fontSize: '0.875rem',
              }}
            >
              <option value="all">All MFCs ({data?.stats?.total || 0})</option>
              {mfcOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} ({opt.count})
                </option>
              ))}
            </select>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '0.5rem', marginLeft: 'auto' }}>
            <button
              onClick={() => handleGenerate('selected')}
              disabled={generating || selectedProducts.size === 0}
              style={{
                padding: '0.5rem 1rem',
                background: selectedProducts.size > 0
                  ? 'linear-gradient(135deg, #3b82f6, #8b5cf6)'
                  : '#475569',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: selectedProducts.size > 0 ? 'pointer' : 'not-allowed',
                fontWeight: '500',
                fontSize: '0.875rem',
              }}
            >
              Generate Selected ({selectedProducts.size})
            </button>
            <button
              onClick={() => handleGenerate('by-mfc')}
              disabled={generating || selectedMfc === 'all'}
              style={{
                padding: '0.5rem 1rem',
                background: selectedMfc !== 'all'
                  ? 'linear-gradient(135deg, #10b981, #059669)'
                  : '#475569',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: selectedMfc !== 'all' ? 'pointer' : 'not-allowed',
                fontWeight: '500',
                fontSize: '0.875rem',
              }}
            >
              Generate by MFC
            </button>
            <button
              onClick={() => handleGenerate('all')}
              disabled={generating}
              style={{
                padding: '0.5rem 1rem',
                background: 'linear-gradient(135deg, #f59e0b, #d97706)',
                color: 'white',
                border: 'none',
                borderRadius: '0.5rem',
                cursor: 'pointer',
                fontWeight: '500',
                fontSize: '0.875rem',
              }}
            >
              Generate All
            </button>
          </div>
        </div>

        {/* Stats Row */}
        {data?.stats && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '1rem',
            marginBottom: '1rem',
          }}>
            <div style={{
              background: 'rgba(59, 130, 246, 0.1)',
              borderRadius: '0.5rem',
              padding: '1rem',
              borderLeft: '4px solid #3b82f6',
            }}>
              <div style={{ color: '#60a5fa', fontSize: '1.5rem', fontWeight: '700' }}>{data.stats.total}</div>
              <div style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Total Products</div>
            </div>
            <div style={{
              background: 'rgba(16, 185, 129, 0.1)',
              borderRadius: '0.5rem',
              padding: '1rem',
              borderLeft: '4px solid #10b981',
            }}>
              <div style={{ color: '#10b981', fontSize: '1.5rem', fontWeight: '700' }}>{data.stats.withSpec}</div>
              <div style={{ color: '#94a3b8', fontSize: '0.75rem' }}>With Existing Spec</div>
            </div>
            <div style={{
              background: 'rgba(245, 158, 11, 0.1)',
              borderRadius: '0.5rem',
              padding: '1rem',
              borderLeft: '4px solid #f59e0b',
            }}>
              <div style={{ color: '#f59e0b', fontSize: '1.5rem', fontWeight: '700' }}>{data.stats.withoutSpec}</div>
              <div style={{ color: '#94a3b8', fontSize: '0.75rem' }}>New (Version 0)</div>
            </div>
            <div style={{
              background: 'rgba(139, 92, 246, 0.1)',
              borderRadius: '0.5rem',
              padding: '1rem',
              borderLeft: '4px solid #8b5cf6',
            }}>
              <div style={{ color: '#a78bfa', fontSize: '1.5rem', fontWeight: '700' }}>{data.stats.mfcCount}</div>
              <div style={{ color: '#94a3b8', fontSize: '0.75rem' }}>MFC Groups</div>
            </div>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '0.5rem',
            padding: '1rem',
            marginBottom: '1rem',
            color: '#f87171',
          }}>
            ❌ {error}
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div style={{
            background: 'rgba(30, 41, 59, 0.5)',
            borderRadius: '0.75rem',
            padding: '3rem',
            textAlign: 'center',
            color: '#94a3b8',
          }}>
            Loading product data...
          </div>
        ) : (
          /* Data Table */
          <div style={{
            background: 'rgba(30, 41, 59, 0.5)',
            borderRadius: '0.75rem',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            overflow: 'hidden',
          }}>
            <div style={{ overflowX: 'auto', maxHeight: '75vh' }}>
              <table style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '0.8125rem',
              }}>
                <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr style={{
                    background: 'rgba(15, 23, 42, 0.95)',
                    borderBottom: '2px solid rgba(148, 163, 184, 0.2)',
                    backdropFilter: 'blur(4px)'
                  }}>
                    <th style={{ padding: '0.75rem 0.5rem', textAlign: 'center', color: '#94a3b8', fontWeight: '600', width: '40px' }}>
                      <input
                        type="checkbox"
                        checked={selectedProducts.size === filteredProducts.length && filteredProducts.length > 0}
                        onChange={handleSelectAll}
                        style={{ cursor: 'pointer' }}
                      />
                    </th>
                    {renderHeader('SR. NO', 'srNo', '50px', true, false)}
                    {renderHeader('PRODUCT NAME', 'mfcName', '200px')}
                    {renderHeader('MFC. CODE', 'mfcCode', '150px')}
                    {renderHeader('BPR CODE', 'bprProductCode', '120px')}
                    {renderHeader('BRAND / GENERIC', 'brandGeneric', '200px')}
                    {renderHeader('TEST TYPE', 'testType', '120px')}
                    {renderHeader('VERSION', 'versionNo', '80px')}
                    {renderHeader('STATUS', 'status', '80px', true, false)}
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                        No products found. Import product master data first.
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((product, idx) => {
                      const rowSpan = getRowSpan(idx);
                      const isRowStart = rowSpan > 0;
                      
                      return (
                        <tr
                          key={product.productCode}
                          id={`row-${product.productCode}`}
                          style={{
                            background: product.isMaster 
                              ? 'rgba(16, 185, 129, 0.15)' 
                              : idx % 2 === 0 
                                ? 'rgba(30, 41, 59, 0.3)' 
                                : 'rgba(255, 255, 255, 0.02)',
                            borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
                            borderLeft: product.isMaster ? '4px solid #10b981' : 'none',
                          }}
                        >
                          {/* Checkbox - Always Rendered */}
                          <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={selectedProducts.has(product.productCode)}
                              onChange={() => toggleProduct(product.productCode)}
                              disabled={product.isMaster}
                              style={{ cursor: product.isMaster ? 'not-allowed' : 'pointer' }}
                            />
                          </td>

                          {/* Merged Columns: SR NO, Product Name (MFC Name), MFC CODE */}
                          {/* Note: If sorted by other columns, rowSpan might separate identical items. 
                              Standard rowSpan logic merges CONSECUTIVE items. This is acceptable behavior. */}
                          {isRowStart && (
                            <>
                              <td rowSpan={rowSpan} style={{ 
                                padding: '0.5rem', 
                                color: '#64748b', 
                                textAlign: 'center',
                                verticalAlign: 'top',
                                borderRight: '1px solid rgba(148, 163, 184, 0.1)'
                              }}>
                                {product.srNo}
                              </td>
                              <td rowSpan={rowSpan} style={{ 
                                padding: '0.5rem', 
                                color: '#e2e8f0', 
                                verticalAlign: 'top',
                                borderRight: '1px solid rgba(148, 163, 184, 0.1)',
                                fontWeight: '500'
                              }}>
                                {product.mfcName || product.productName} 
                              </td>
                              <td rowSpan={rowSpan} style={{ 
                                padding: '0.5rem', 
                                color: '#60a5fa', 
                                fontFamily: 'monospace', 
                                fontSize: '0.75rem',
                                verticalAlign: 'top',
                                borderRight: '1px solid rgba(148, 163, 184, 0.1)' 
                              }}>
                                {product.mfcCode || '-'}
                              </td>
                            </>
                          )}

                          {/* Individual Columns */}
                          <td style={{ padding: '0.5rem', color: '#a78bfa', fontFamily: 'monospace', fontSize: '0.75rem' }}>
                            {product.bprProductCode}
                          </td>
                          <td style={{ padding: '0.5rem', color: '#94a3b8' }}>
                            {product.brandGeneric}
                            {product.isMaster && (
                              <span style={{
                                marginLeft: '0.5rem',
                                padding: '0.125rem 0.5rem',
                                background: 'linear-gradient(135deg, #10b981, #059669)',
                                borderRadius: '9999px',
                                fontSize: '0.625rem',
                                fontWeight: '600',
                                color: 'white',
                              }}>
                                MASTER
                              </span>
                            )}
                          </td>
                          <td style={{ 
                            padding: '0.5rem', 
                            textAlign: 'center',
                            background: product.testType 
                              ? `rgba(${product.status === 'green' ? '16, 185, 129' : product.status === 'yellow' ? '245, 158, 11' : '239, 68, 68'}, 0.2)`
                              : 'transparent',
                          }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                                <span style={{
                                    padding: '0.25rem 0.5rem',
                                    borderRadius: '0.25rem',
                                    background: getStatusColor(product.status),
                                    color: 'white',
                                    fontWeight: '600',
                                    fontSize: '0.75rem',
                                }}>
                                    {product.testType || '—'}
                                </span>
                                {product.testType && !product.isMaster && (
                                    <button 
                                        onClick={() => scrollToMaster(product.testType)}
                                        title="Go to Master Product"
                                        style={{
                                            background: 'none',
                                            border: 'none',
                                            cursor: 'pointer',
                                            fontSize: '0.875rem',
                                            color: '#60a5fa',
                                            padding: 0,
                                            display: 'flex',
                                            alignItems: 'center'
                                        }}
                                    >
                                        ⬆️
                                    </button>
                                )}
                              </div>
                          </td>
                          <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                            <span style={{
                              padding: '0.25rem 0.5rem',
                              borderRadius: '0.25rem',
                              background: product.hasExistingSpec ? 'rgba(16, 185, 129, 0.2)' : 'rgba(59, 130, 246, 0.2)',
                              color: product.hasExistingSpec ? '#10b981' : '#60a5fa',
                              fontWeight: '600',
                              fontSize: '0.75rem',
                            }}>
                              v{product.versionNo}
                            </span>
                          </td>
                          <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                            <span style={{
                              width: '12px',
                              height: '12px',
                              borderRadius: '50%',
                              background: getStatusColor(product.status),
                              display: 'inline-block',
                            }} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Generating Overlay */}
        {generating && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}>
            <div style={{
              background: 'rgba(30, 41, 59, 0.95)',
              borderRadius: '1rem',
              padding: '2rem 3rem',
              textAlign: 'center',
            }}>
              <div style={{
                width: '48px',
                height: '48px',
                border: '4px solid rgba(59, 130, 246, 0.3)',
                borderTopColor: '#3b82f6',
                borderRadius: '50%',
                animation: 'spin 1s linear infinite',
                margin: '0 auto 1rem auto',
              }} />
              <div style={{ color: '#f8fafc', fontWeight: '600' }}>Generating DOCX files...</div>
              <div style={{ color: '#94a3b8', fontSize: '0.875rem', marginTop: '0.5rem' }}>Please wait</div>
            </div>
          </div>
        )}

        {/* Result Modal */}
        {showResultModal && generationResult && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}>
            <div style={{
              background: 'linear-gradient(135deg, #1e293b, #0f172a)',
              borderRadius: '1rem',
              padding: '2rem',
              maxWidth: '600px',
              width: '90%',
              maxHeight: '80vh',
              overflow: 'auto',
              border: `1px solid ${generationResult.success ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
            }}>
              <h2 style={{
                color: generationResult.success ? '#10b981' : '#f87171',
                margin: '0 0 1rem 0',
                fontSize: '1.25rem',
              }}>
                {generationResult.success ? '✅ Generation Complete!' : '⚠️ Generation Completed with Errors'}
              </h2>

              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '1rem',
                marginBottom: '1.5rem',
              }}>
                <div style={{
                  background: 'rgba(16, 185, 129, 0.1)',
                  borderRadius: '0.5rem',
                  padding: '1rem',
                  textAlign: 'center',
                }}>
                  <div style={{ color: '#10b981', fontSize: '1.5rem', fontWeight: '700' }}>{generationResult.generated}</div>
                  <div style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Generated</div>
                </div>
                <div style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  borderRadius: '0.5rem',
                  padding: '1rem',
                  textAlign: 'center',
                }}>
                  <div style={{ color: '#f87171', fontSize: '1.5rem', fontWeight: '700' }}>{generationResult.failed}</div>
                  <div style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Failed</div>
                </div>
                <div style={{
                  background: 'rgba(59, 130, 246, 0.1)',
                  borderRadius: '0.5rem',
                  padding: '1rem',
                  textAlign: 'center',
                }}>
                  <div style={{ color: '#60a5fa', fontSize: '1.5rem', fontWeight: '700' }}>{generationResult.totalRequested}</div>
                  <div style={{ color: '#94a3b8', fontSize: '0.75rem' }}>Total</div>
                </div>
              </div>

              {generationResult.generatedFiles.length > 0 && (
                <div style={{
                  background: 'rgba(16, 185, 129, 0.1)',
                  borderRadius: '0.5rem',
                  padding: '1rem',
                  marginBottom: '1rem',
                }}>
                  <strong style={{ color: '#10b981', fontSize: '0.875rem' }}>Generated Files:</strong>
                  <ul style={{
                    margin: '0.5rem 0 0 0',
                    paddingLeft: '1.25rem',
                    color: '#a7f3d0',
                    fontSize: '0.75rem',
                    maxHeight: '150px',
                    overflow: 'auto',
                  }}>
                    {generationResult.generatedFiles.map((file, i) => (
                      <li key={i} style={{ fontFamily: 'monospace' }}>{file}</li>
                    ))}
                  </ul>
                </div>
              )}

              {generationResult.errors.length > 0 && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  borderRadius: '0.5rem',
                  padding: '1rem',
                  marginBottom: '1rem',
                }}>
                  <strong style={{ color: '#f87171', fontSize: '0.875rem' }}>Errors:</strong>
                  <ul style={{
                    margin: '0.5rem 0 0 0',
                    paddingLeft: '1.25rem',
                    color: '#fca5a5',
                    fontSize: '0.75rem',
                  }}>
                    {generationResult.errors.map((err, i) => (
                      <li key={i}>{err.productCode}: {err.error}</li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                onClick={() => setShowResultModal(false)}
                style={{
                  width: '100%',
                  padding: '0.75rem',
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
          </div>
        )}
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
