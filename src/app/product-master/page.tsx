'use client';
import { useState, useEffect, useMemo } from 'react';

interface Product {
  _id: string;
  productCode: string;
  productName?: string;
  masterCardNumber?: string;
  department?: string;
  effectiveBatchNo?: string;
  sourceFile?: string;
  createdAt?: string;
}

interface ManufacturedStats {
  totalProducts: number;
  manufacturedCount: number;
  nonManufacturedCount: number;
  manufacturedCodes?: string[];
}

type ManufactureFilter = 'all' | 'manufactured' | 'non-manufactured';
type ErrorFilter = 'all' | 'missing' | 'mismatch';
type ActiveTab = 'productCode' | 'mfc' | 'batch';

export default function ProductMasterPage() {
  const [loading, setLoading] = useState(false);
  const [logs, setLogs] = useState<{ type: string; message: string; file?: string }[]>([]);
  const [data, setData] = useState<Product[]>([]);
  const [stats, setStats] = useState<ManufacturedStats | null>(null);
  const [manufacturedCodes, setManufacturedCodes] = useState<Set<string>>(new Set());

  const [manufactureFilter, setManufactureFilter] = useState<ManufactureFilter>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [errorFilter, setErrorFilter] = useState<ErrorFilter | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<ActiveTab>('productCode');
  const [sortConfig, setSortConfig] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);

  useEffect(() => {
    fetchStoredData();
    fetchStats();
  }, []);

  const fetchStoredData = async () => {
    try {
      const res = await fetch('/api/product-master/fetch', { method: 'GET' });
      const json = await res.json();
      if (json.data) setData(json.data);
    } catch (err) {
      console.error('Failed to load initial data', err);
    }
  };

  const fetchStats = async () => {
    try {
      const res = await fetch('/api/product-master/manufactured-stats');
      const json = await res.json();
      if (json.success) {
        setStats(json);
        if (json.manufacturedCodes) {
          setManufacturedCodes(new Set(json.manufacturedCodes));
        }
      }
    } catch (err) {
      console.error('Failed to load stats', err);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    setLogs([]);
    try {
      const res = await fetch('/api/product-master/fetch', { method: 'POST' });
      const json = await res.json();
      if (json.logs) setLogs(json.logs);
      if (json.data) setData(json.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      fetchStats();
    }
  };

  const handleClearData = async () => {
    if (!confirm('Are you sure you want to delete ALL Product Master data? This cannot be undone.')) return;
    setLoading(true);
    try {
      await fetch('/api/product-master/fetch', { method: 'DELETE' });
      setData([]);
      setStats(null);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const isManufactured = (code: string) => manufacturedCodes.has(code);
  const isMissing = (p: Product) => !p.effectiveBatchNo;

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    data.forEach(p => {
      if (p.createdAt) {
        const y = new Date(p.createdAt).getFullYear().toString();
        years.add(y);
      }
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [data]);

  const filteredData = useMemo(() => {
    let result = [...data];

    if (manufactureFilter === 'manufactured') {
      result = result.filter(p => isManufactured(p.productCode));
    } else if (manufactureFilter === 'non-manufactured') {
      result = result.filter(p => !isManufactured(p.productCode));
    }

    if (yearFilter !== 'all') {
      result = result.filter(p => {
        if (!p.createdAt) return false;
        return new Date(p.createdAt).getFullYear().toString() === yearFilter;
      });
    }

    if (errorFilter === 'missing') {
      result = result.filter(p => isMissing(p));
    } else if (errorFilter === 'mismatch') {
      result = result.filter(p => !isMissing(p) && isManufactured(p.productCode));
    } else if (errorFilter === 'all') {
      result = result.filter(p => isMissing(p));
    }

    if (searchTerm.trim()) {
      const t = searchTerm.toLowerCase();
      result = result.filter(p =>
        p.productCode?.toLowerCase().includes(t) ||
        p.productName?.toLowerCase().includes(t) ||
        p.department?.toLowerCase().includes(t) ||
        p.masterCardNumber?.toLowerCase().includes(t)
      );
    }

    if (sortConfig) {
      result.sort((a: any, b: any) => {
        const av = a[sortConfig.key] ?? '';
        const bv = b[sortConfig.key] ?? '';
        const cmp = String(av).localeCompare(String(bv));
        return sortConfig.dir === 'asc' ? cmp : -cmp;
      });
    }

    return result;
  }, [data, manufactureFilter, yearFilter, errorFilter, searchTerm, sortConfig, manufacturedCodes]);

  const missingCount = useMemo(() => data.filter(p => isMissing(p)).length, [data]);
  const mismatchCount = useMemo(() => data.filter(p => !isMissing(p) && isManufactured(p.productCode)).length, [data, manufacturedCodes]);
  const totalErrors = missingCount;

  const hasActiveFilters = manufactureFilter !== 'all' || yearFilter !== 'all' || errorFilter !== null || searchTerm !== '';

  const resetFilters = () => {
    setManufactureFilter('all');
    setYearFilter('all');
    setErrorFilter(null);
    setSearchTerm('');
    setSortConfig(null);
  };

  const handleSort = (key: string) => {
    setSortConfig(prev =>
      prev?.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' }
    );
  };

  const sortIcon = (key: string) => {
    if (sortConfig?.key !== key) return <span style={{ color: '#6b7280', marginLeft: 3 }}>⇅</span>;
    return <span style={{ color: '#7c3aed', marginLeft: 3 }}>{sortConfig.dir === 'asc' ? '↑' : '↓'}</span>;
  };

  const exportToExcel = () => {
    const headers = ['SR NO', 'Product Code', 'Generic Name', 'Master Card No', 'Therapeutic Category', 'Product Name', 'Department', 'Storage Condition', 'Product Type', 'Spec', 'Eff. Batch No', 'Status'];
    const rows = filteredData.map((p, i) => [
      i + 1,
      p.productCode,
      '',
      p.masterCardNumber || '',
      '',
      p.productName || '',
      p.department || '',
      '',
      '',
      '',
      p.effectiveBatchNo || '',
      isMissing(p) ? 'MISSING' : '',
    ]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `product-master-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const total = stats?.totalProducts ?? data.length;
  const nonMfgCount = stats?.nonManufacturedCount ?? 0;

  return (
    <div style={{ minHeight: '100vh', background: '#f3f4f6', fontFamily: "'Inter', -apple-system, sans-serif" }}>
      {/* Top Header Bar */}
      <div style={{
        background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
        padding: '0 2rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: '64px',
        boxShadow: '0 2px 8px rgba(79,70,229,0.3)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ fontSize: '1.25rem' }}>☰</span>
          <div>
            <div style={{ color: '#fff', fontWeight: '700', fontSize: '1.1rem', lineHeight: 1.2 }}>
              Product Master
            </div>
            <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: '0.72rem' }}>
              Complete Product Database – {total.toLocaleString()} Products
            </div>
          </div>
        </div>

        {/* Right side: summary chips + back button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {/* Total chip */}
          <div style={{
            background: 'rgba(255,255,255,0.12)',
            border: '1px solid rgba(255,255,255,0.25)',
            borderRadius: '0.5rem',
            padding: '0.3rem 0.85rem',
            color: '#fff',
            fontSize: '0.78rem',
            lineHeight: 1,
            textAlign: 'center',
          }}>
            <div style={{ opacity: 0.8, marginBottom: 2 }}>Total</div>
            <div style={{ fontSize: '1.1rem', fontWeight: '700' }}>{total.toLocaleString()}</div>
          </div>

          {/* Non-Manufactured chip */}
          <div style={{
            background: 'rgba(251,191,36,0.18)',
            border: '1px solid rgba(251,191,36,0.45)',
            borderRadius: '0.5rem',
            padding: '0.3rem 0.85rem',
            color: '#fde68a',
            fontSize: '0.78rem',
            lineHeight: 1,
            textAlign: 'center',
          }}>
            <div style={{ opacity: 0.85, marginBottom: 2 }}>Non-Manufactured</div>
            <div style={{ fontSize: '1.1rem', fontWeight: '700' }}>{nonMfgCount.toLocaleString()}</div>
          </div>

          {/* Errors chip */}
          <div style={{
            background: 'rgba(239,68,68,0.18)',
            border: '1px solid rgba(239,68,68,0.45)',
            borderRadius: '0.5rem',
            padding: '0.3rem 0.85rem',
            color: '#fca5a5',
            fontSize: '0.78rem',
            lineHeight: 1,
            textAlign: 'center',
          }}>
            <div style={{ opacity: 0.85, marginBottom: 2 }}>Errors</div>
            <div style={{ fontSize: '1.1rem', fontWeight: '700' }}>{totalErrors}</div>
          </div>

          <button
            onClick={() => window.location.href = '/'}
            style={{
              background: 'rgba(255,255,255,0.15)',
              border: '1px solid rgba(255,255,255,0.3)',
              borderRadius: '0.5rem',
              color: '#fff',
              padding: '0.45rem 1rem',
              cursor: 'pointer',
              fontWeight: '600',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            🏠 Back to Home
          </button>
        </div>
      </div>

      {/* Main content */}
      <div style={{ padding: '1.25rem 2rem', maxWidth: '1600px', margin: '0 auto' }}>

        {/* Filter Panel */}
        <div style={{
          background: '#fff',
          borderRadius: '0.75rem',
          padding: '1rem 1.25rem',
          marginBottom: '1rem',
          boxShadow: '0 1px 4px rgba(0,0,0,0.07)',
        }}>
          {/* Row 1: All pill + Reset */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem' }}>
            <button
              onClick={resetFilters}
              style={{
                background: manufactureFilter === 'all' && yearFilter === 'all' && !errorFilter ? '#e0e7ff' : '#f1f5f9',
                border: '1px solid ' + (manufactureFilter === 'all' && yearFilter === 'all' && !errorFilter ? '#6366f1' : '#d1d5db'),
                borderRadius: '999px',
                padding: '0.3rem 0.9rem',
                color: manufactureFilter === 'all' && yearFilter === 'all' && !errorFilter ? '#4338ca' : '#374151',
                fontWeight: '600',
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              All ({total.toLocaleString()})
            </button>
            <button
              onClick={resetFilters}
              style={{
                background: '#f8fafc',
                border: '1px solid #d1d5db',
                borderRadius: '0.4rem',
                padding: '0.3rem 0.9rem',
                color: '#374151',
                fontWeight: '500',
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              Reset filters
            </button>
          </div>

          {/* Row 2: Manufactured / Non-Manufactured toggles */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem' }}>
            <button
              onClick={() => setManufactureFilter(f => f === 'manufactured' ? 'all' : 'manufactured')}
              style={{
                background: manufactureFilter === 'manufactured' ? '#10b981' : '#f1f5f9',
                border: '1px solid ' + (manufactureFilter === 'manufactured' ? '#10b981' : '#d1d5db'),
                borderRadius: '999px',
                padding: '0.35rem 1rem',
                color: manufactureFilter === 'manufactured' ? '#fff' : '#374151',
                fontWeight: '600',
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              Manufactured
              <span style={{
                background: manufactureFilter === 'manufactured' ? 'rgba(255,255,255,0.25)' : '#d1fae5',
                color: manufactureFilter === 'manufactured' ? '#fff' : '#065f46',
                borderRadius: '999px',
                padding: '0 0.45rem',
                fontSize: '0.75rem',
                fontWeight: '700',
              }}>
                {stats?.manufacturedCount ?? 0}
              </span>
            </button>

            <button
              onClick={() => setManufactureFilter(f => f === 'non-manufactured' ? 'all' : 'non-manufactured')}
              style={{
                background: manufactureFilter === 'non-manufactured' ? '#f59e0b' : '#f1f5f9',
                border: '1px solid ' + (manufactureFilter === 'non-manufactured' ? '#f59e0b' : '#d1d5db'),
                borderRadius: '999px',
                padding: '0.35rem 1rem',
                color: manufactureFilter === 'non-manufactured' ? '#fff' : '#374151',
                fontWeight: '500',
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              Non-Manufactured
              <span style={{
                background: manufactureFilter === 'non-manufactured' ? 'rgba(255,255,255,0.25)' : '#fef3c7',
                color: manufactureFilter === 'non-manufactured' ? '#fff' : '#92400e',
                borderRadius: '999px',
                padding: '0 0.45rem',
                fontSize: '0.75rem',
                fontWeight: '600',
              }}>
                {stats?.nonManufacturedCount ?? 0}
              </span>
            </button>
          </div>

          {/* Row 3: Year filter */}
          {availableYears.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <span style={{ color: '#6b7280', fontSize: '0.75rem', fontWeight: '600', textTransform: 'uppercase', minWidth: 40 }}>Year:</span>
              {['all', ...availableYears].map(y => {
                const count = y === 'all'
                  ? filteredData.length
                  : data.filter(p => p.createdAt && new Date(p.createdAt).getFullYear().toString() === y).length;
                return (
                  <button
                    key={y}
                    onClick={() => setYearFilter(y)}
                    style={{
                      background: yearFilter === y ? '#ede9fe' : 'transparent',
                      border: '1px solid ' + (yearFilter === y ? '#7c3aed' : '#e5e7eb'),
                      borderRadius: '999px',
                      padding: '0.2rem 0.7rem',
                      color: yearFilter === y ? '#6d28d9' : '#4b5563',
                      fontWeight: yearFilter === y ? '600' : '400',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    {y === 'all' ? `All (${stats?.manufacturedCount ?? 0})` : `${y} (${count})`}
                  </button>
                );
              })}
            </div>
          )}

          {/* Row 4: Status filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <span style={{ color: '#6b7280', fontSize: '0.75rem', fontWeight: '600', textTransform: 'uppercase', minWidth: 40 }}>Status:</span>
            <button
              onClick={() => setErrorFilter(f => f === 'missing' ? null : 'missing')}
              style={{
                background: errorFilter === 'missing' ? '#dc2626' : '#fee2e2',
                border: '1px solid ' + (errorFilter === 'missing' ? '#dc2626' : '#fca5a5'),
                borderRadius: '999px',
                padding: '0.3rem 1rem',
                color: errorFilter === 'missing' ? '#fff' : '#dc2626',
                fontWeight: '600',
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              Missing Effective Batch Number
              <span style={{
                background: errorFilter === 'missing' ? 'rgba(255,255,255,0.25)' : '#fca5a5',
                color: errorFilter === 'missing' ? '#fff' : '#991b1b',
                borderRadius: '999px',
                padding: '0 0.45rem',
                fontSize: '0.72rem',
                fontWeight: '700',
                minWidth: '1.25rem',
                textAlign: 'center',
              }}>
                {missingCount}
              </span>
            </button>
            {totalErrors > 0 && (
              <>
                <button
                  onClick={() => setErrorFilter(f => f === 'all' ? null : 'all')}
                  style={{
                    background: errorFilter === 'all' ? '#dc2626' : '#fee2e2',
                    border: '1px solid ' + (errorFilter === 'all' ? '#dc2626' : '#fca5a5'),
                    borderRadius: '999px',
                    padding: '0.3rem 1rem',
                    color: errorFilter === 'all' ? '#fff' : '#dc2626',
                    fontWeight: '600',
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  All Errors
                  <span style={{
                    background: errorFilter === 'all' ? 'rgba(255,255,255,0.25)' : '#fca5a5',
                    color: errorFilter === 'all' ? '#fff' : '#991b1b',
                    borderRadius: '999px',
                    padding: '0 0.45rem',
                    fontSize: '0.72rem',
                    fontWeight: '700',
                    minWidth: '1.25rem',
                    textAlign: 'center',
                  }}>
                    {totalErrors}
                  </span>
                </button>
                {mismatchCount > 0 && (
                  <button
                    onClick={() => setErrorFilter(f => f === 'mismatch' ? null : 'mismatch')}
                    style={{
                      background: errorFilter === 'mismatch' ? '#7c3aed' : '#ede9fe',
                      border: '1px solid ' + (errorFilter === 'mismatch' ? '#7c3aed' : '#c4b5fd'),
                      borderRadius: '999px',
                      padding: '0.3rem 1rem',
                      color: errorFilter === 'mismatch' ? '#fff' : '#7c3aed',
                      fontWeight: '600',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    Mismatch
                    <span style={{
                      background: errorFilter === 'mismatch' ? 'rgba(255,255,255,0.25)' : '#c4b5fd',
                      color: errorFilter === 'mismatch' ? '#fff' : '#5b21b6',
                      borderRadius: '999px',
                      padding: '0 0.45rem',
                      fontSize: '0.72rem',
                      fontWeight: '700',
                      minWidth: '1.25rem',
                      textAlign: 'center',
                    }}>
                      {mismatchCount}
                    </span>
                  </button>
                )}
              </>
            )}
          </div>

          {/* Row 5: Active filters label + Clear */}
          {hasActiveFilters && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ color: '#6b7280', fontSize: '0.75rem', fontWeight: '600', textTransform: 'uppercase' }}>
                Active Filters
              </span>
              <button
                onClick={resetFilters}
                style={{
                  background: 'transparent',
                  border: '1px solid #d1d5db',
                  borderRadius: '0.375rem',
                  padding: '0.25rem 0.75rem',
                  color: '#374151',
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                }}
              >
                Clear/Remove Filters
              </button>
            </div>
          )}
        </div>

        {/* Tab bar + Search + Export */}
        <div style={{
          background: '#fff',
          borderRadius: '0.75rem',
          padding: '0.75rem 1.25rem',
          marginBottom: '0.75rem',
          boxShadow: '0 1px 4px rgba(0,0,0,0.07)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}>
          {/* Tabs */}
          <div style={{ display: 'flex', gap: '0.1rem', background: '#f1f5f9', borderRadius: '0.5rem', padding: '0.2rem' }}>
            {([
              { key: 'productCode', label: 'Product Code' },
              { key: 'mfc', label: 'MFC' },
              { key: 'batch', label: 'Batch' },
            ] as { key: ActiveTab; label: string }[]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                style={{
                  background: activeTab === tab.key ? '#7c3aed' : 'transparent',
                  border: 'none',
                  borderRadius: '0.375rem',
                  padding: '0.4rem 1rem',
                  color: activeTab === tab.key ? '#fff' : '#4b5563',
                  fontWeight: activeTab === tab.key ? '700' : '500',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <input
            type="text"
            placeholder="Search by Product Name, Code, Department..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            style={{
              flex: 1,
              minWidth: '200px',
              padding: '0.45rem 0.9rem',
              border: '1px solid #e5e7eb',
              borderRadius: '0.5rem',
              fontSize: '0.82rem',
              color: '#374151',
              outline: 'none',
              background: '#fafafa',
            }}
          />

          {/* Export */}
          <button
            onClick={exportToExcel}
            style={{
              background: '#10b981',
              border: 'none',
              borderRadius: '0.5rem',
              padding: '0.45rem 1.1rem',
              color: '#fff',
              fontWeight: '600',
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              whiteSpace: 'nowrap',
            }}
          >
            ↓ Export to Excel
          </button>

          {/* Admin actions */}
          <button
            onClick={fetchData}
            disabled={loading}
            style={{
              background: loading ? '#93c5fd' : '#3b82f6',
              border: 'none',
              borderRadius: '0.5rem',
              padding: '0.45rem 1rem',
              color: '#fff',
              fontWeight: '600',
              fontSize: '0.82rem',
              cursor: loading ? 'not-allowed' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {loading ? 'Processing...' : 'Fetch Data'}
          </button>

          <button
            onClick={handleClearData}
            disabled={loading}
            style={{
              background: 'transparent',
              border: '1px solid #fca5a5',
              borderRadius: '0.5rem',
              padding: '0.45rem 1rem',
              color: '#dc2626',
              fontWeight: '600',
              fontSize: '0.82rem',
              cursor: loading ? 'not-allowed' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            Clear All
          </button>
        </div>

        {/* Table */}
        <div style={{
          background: '#fff',
          borderRadius: '0.75rem',
          boxShadow: '0 1px 4px rgba(0,0,0,0.07)',
          overflow: 'hidden',
        }}>
          {/* Table header row */}
          <div style={{
            padding: '0.6rem 1.25rem',
            borderBottom: '1px solid #f1f5f9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <span style={{ fontWeight: '700', fontSize: '0.9rem', color: '#111827', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              ≡ Product Records
            </span>
            <span style={{
              background: '#f1f5f9',
              border: '1px solid #e5e7eb',
              borderRadius: '0.375rem',
              padding: '0.2rem 0.7rem',
              fontSize: '0.75rem',
              color: '#6b7280',
            }}>
              Showing {filteredData.length.toLocaleString()} of {total.toLocaleString()} (All {total.toLocaleString()})
            </span>
          </div>

          <div style={{ overflowX: 'auto', maxHeight: '65vh', overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', position: 'sticky', top: 0, zIndex: 2 }}>
                  {[
                    { key: null, label: 'SR NO', w: 60 },
                    { key: 'productCode', label: 'PRODUCT CODE', w: 110 },
                    { key: 'productName', label: 'GENERIC NAME', w: 200 },
                    { key: 'masterCardNumber', label: 'MASTER CARD NO', w: 140 },
                    { key: null, label: 'THERAPEUTIC CATEGORY', w: 170 },
                    { key: 'productName', label: 'PRODUCT NAME', w: 200 },
                    { key: 'department', label: 'DEPARTMENT', w: 130 },
                    { key: null, label: 'STORAGE CONDITION', w: 160 },
                    { key: null, label: 'PRODUCT TYPE', w: 110 },
                    { key: null, label: 'SPEC', w: 70 },
                    { key: 'effectiveBatchNo', label: 'EFF. BATCH NO', w: 120 },
                    { key: null, label: 'STATUS', w: 140 },
                  ].map((col, ci) => (
                    <th
                      key={ci}
                      onClick={() => col.key && handleSort(col.key)}
                      style={{
                        padding: '0.65rem 0.85rem',
                        textAlign: 'left',
                        fontWeight: '600',
                        fontSize: '0.7rem',
                        color: '#6b7280',
                        letterSpacing: '0.04em',
                        borderBottom: '2px solid #e5e7eb',
                        borderRight: '1px solid #f1f5f9',
                        cursor: col.key ? 'pointer' : 'default',
                        whiteSpace: 'nowrap',
                        minWidth: col.w,
                        userSelect: 'none',
                      }}
                    >
                      {col.label}{col.key && sortIcon(col.key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredData.length === 0 && (
                  <tr>
                    <td colSpan={12} style={{ padding: '3rem', textAlign: 'center', color: '#9ca3af', fontSize: '0.9rem' }}>
                      No records found.
                    </td>
                  </tr>
                )}
                {filteredData.map((p, i) => {
                  const missing = isMissing(p);
                  const hasError = missing;
                  return (
                    <tr
                      key={p._id || i}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        background: i % 2 === 0 ? '#fff' : '#fafafa',
                      }}
                    >
                      {/* Left accent border via first cell */}
                      <td style={{
                        padding: '0.6rem 0.85rem',
                        color: '#9ca3af',
                        fontWeight: '500',
                        borderLeft: hasError ? '3px solid #ef4444' : '3px solid transparent',
                      }}>
                        {i + 1}
                      </td>
                      <td style={{ padding: '0.6rem 0.85rem', color: '#111827', fontWeight: '600' }}>
                        {p.productCode}
                      </td>
                      {/* Generic Name — same as productName in our data */}
                      <td style={{ padding: '0.6rem 0.85rem', color: '#374151', maxWidth: 200 }}>
                        <span title={p.productName} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.productName || '–'}
                        </span>
                      </td>
                      <td style={{ padding: '0.6rem 0.85rem', color: '#374151' }}>
                        {p.masterCardNumber || '–'}
                      </td>
                      {/* Therapeutic Category — not in model */}
                      <td style={{ padding: '0.6rem 0.85rem' }}>
                        {p.department ? (
                          <span style={{
                            background: '#fef3c7',
                            color: '#92400e',
                            padding: '0.15rem 0.55rem',
                            borderRadius: '999px',
                            fontSize: '0.7rem',
                            fontWeight: '600',
                          }}>
                            {p.department}
                          </span>
                        ) : <span style={{ color: '#d1d5db' }}>–</span>}
                      </td>
                      {/* Product Name */}
                      <td style={{ padding: '0.6rem 0.85rem', color: '#374151', maxWidth: 200 }}>
                        <span title={p.productName} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {p.productName || '–'}
                        </span>
                      </td>
                      {/* Department */}
                      <td style={{ padding: '0.6rem 0.85rem', color: '#374151' }}>
                        {p.department || '–'}
                      </td>
                      {/* Storage Condition — not in model */}
                      <td style={{ padding: '0.6rem 0.85rem', color: '#9ca3af', maxWidth: 160 }}>
                        <span title="" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>–</span>
                      </td>
                      {/* Product Type — not in model */}
                      <td style={{ padding: '0.6rem 0.85rem' }}>
                        <span style={{
                          background: '#ede9fe',
                          color: '#5b21b6',
                          padding: '0.15rem 0.55rem',
                          borderRadius: '0.25rem',
                          fontSize: '0.7rem',
                          fontWeight: '600',
                        }}>
                          –
                        </span>
                      </td>
                      {/* Spec — not in model */}
                      <td style={{ padding: '0.6rem 0.85rem', color: '#6b7280', textAlign: 'center' }}>–</td>
                      {/* Eff. Batch No */}
                      <td style={{ padding: '0.6rem 0.85rem', color: '#374151' }}>
                        {p.effectiveBatchNo || <span style={{ color: '#d1d5db' }}>–</span>}
                      </td>
                      {/* Status */}
                      <td style={{ padding: '0.6rem 0.85rem' }}>
                        {missing ? (
                          <div style={{ color: '#dc2626', fontWeight: '600', fontSize: '0.72rem' }}>
                            <div style={{ marginBottom: 2 }}>MISSING:</div>
                            <div style={{ fontWeight: '500' }}>• Effective Batch No</div>
                          </div>
                        ) : (
                          <span style={{ color: '#10b981', fontWeight: '600', fontSize: '0.72rem' }}>✓ OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Logs panel (collapsed by default, only shown after fetch) */}
        {logs.length > 0 && (
          <details style={{ marginTop: '1rem' }}>
            <summary style={{
              cursor: 'pointer',
              background: '#1e293b',
              color: '#94a3b8',
              padding: '0.6rem 1rem',
              borderRadius: '0.5rem',
              fontSize: '0.8rem',
              fontWeight: '600',
              userSelect: 'none',
            }}>
              Processing Logs ({logs.length})
            </summary>
            <div style={{
              background: '#0f172a',
              borderRadius: '0 0 0.5rem 0.5rem',
              padding: '1rem',
              maxHeight: '300px',
              overflowY: 'auto',
              fontFamily: 'monospace',
              fontSize: '0.75rem',
            }}>
              {logs.map((log, i) => (
                <div key={i} style={{
                  color: log.type === 'success' ? '#34d399'
                    : log.type === 'error' ? '#f87171'
                    : log.type === 'warning' ? '#fb923c'
                    : log.type === 'duplicate' ? '#fbbf24'
                    : '#93c5fd',
                  marginBottom: 4,
                }}>
                  {log.type === 'success' ? '✔' : log.type === 'error' ? '✘' : log.type === 'warning' ? '⚠' : '•'} {log.message}
                  {log.file && <span style={{ color: '#475569', display: 'block', paddingLeft: 16, fontSize: '0.7rem' }}>{log.file}</span>}
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
