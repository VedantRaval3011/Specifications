'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

interface PharmacopoeiaItem {
  code: string;
  name: string;
  types: string[];
}

interface AggregatedGroup {
  label: string;
  count: number;
  items: PharmacopoeiaItem[];
}

interface StatsResponse {
  success: boolean;
  totalItems: number;
  distinctProductCodes: number;
  data: AggregatedGroup[];
  error?: string;
}

export default function PharmacopoeiaStatsPage() {
  const [data, setData] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchStats();
  }, []);

  async function fetchStats() {
    try {
      setLoading(true);
      const res = await fetch('/api/pharmacopoeia-stats');
      const json = await res.json();
      if (json.success) {
        setData(json);
      } else {
        setError(json.error || 'Failed to fetch data');
      }
    } catch (err) {
      setError('An error occurred while fetching data');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  const filteredItems = (() => {
    if (!data) return [];
    
    let items: PharmacopoeiaItem[] = [];
    
    // If a group is selected, show only that group
    if (selectedGroup) {
      const group = data.data.find(g => g.label === selectedGroup);
      if (group) {
        items = group.items;
      }
    } else {
      // Otherwise show all items flattened
      items = data.data.flatMap(g => g.items);
    }

    // Apply search filter
    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      items = items.filter(item => 
        item.code.toLowerCase().includes(lower) || 
        item.name?.toLowerCase().includes(lower)
      );
    }

    return items;
  })();

  const COLORS = {
    'IP': 'from-blue-500 to-indigo-600',
    'BP': 'from-emerald-500 to-teal-600',
    'USP': 'from-amber-500 to-orange-600',
    'IH': 'from-purple-500 to-violet-600',
    'Unknown': 'from-gray-500 to-slate-600',
    'EP': 'from-pink-500 to-rose-600',
    'CP': 'from-red-500 to-red-700',
    'JP': 'from-red-300 to-pink-300',
  };

  const getGradient = (label: string) => {
    // Check if label contains any of the keys
    for (const [key, gradient] of Object.entries(COLORS)) {
      if (label.includes(key)) return gradient;
    }
    return COLORS['Unknown'];
  };

  return (
    <div style={{ 
      minHeight: '100vh', 
      background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)',
      color: '#e2e8f0',
      padding: '2rem',
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    }}>
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
          <div>
            <h1 style={{ 
              fontSize: '2rem', 
              fontWeight: '700', 
              background: 'linear-gradient(135deg, #f472b6, #ec4899)', 
              WebkitBackgroundClip: 'text', 
              WebkitTextFillColor: 'transparent',
              margin: 0 
            }}>
              💊 Pharmacopoeia Analysis
            </h1>
            <p style={{ color: '#94a3b8', marginTop: '0.5rem' }}>
              Analyze product codes by pharmacopoeial standards
            </p>
          </div>
          <Link 
            href="/"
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
            ← Home
          </Link>
        </div>

        {error && (
          <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', borderRadius: '0.5rem', marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: 'center', padding: '4rem' }}>
            <div className="spinner" style={{ 
              width: '48px', height: '48px', 
              border: '4px solid rgba(255,255,255,0.1)', borderTopColor: '#f472b6', 
              borderRadius: '50%', margin: '0 auto 1rem', animation: 'spin 1s linear infinite' 
            }} />
            <p>Analyzing product codes...</p>
            <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
          </div>
        ) : (
          <>
            {/* Stats Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
              <div 
                onClick={() => setSelectedGroup(null)}
                style={{
                  background: !selectedGroup ? 'rgba(255, 255, 255, 0.1)' : 'rgba(30, 41, 59, 0.6)',
                  border: !selectedGroup ? '1px solid #f472b6' : '1px solid rgba(148, 163, 184, 0.2)',
                  borderRadius: '1rem',
                  padding: '1.5rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  boxShadow: !selectedGroup ? '0 0 20px rgba(244, 114, 182, 0.2)' : 'none'
                }}
              >
                <div style={{ fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Items</div>
                <div style={{ fontSize: '2rem', fontWeight: 'bold' }}>{data?.totalItems}</div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{data?.distinctProductCodes} distinct codes</div>
              </div>

              {data?.data.map((group) => (
                <div 
                  key={group.label}
                  onClick={() => setSelectedGroup(group.label === selectedGroup ? null : group.label)}
                  style={{
                    background: selectedGroup === group.label ? 'rgba(255, 255, 255, 0.1)' : 'rgba(30, 41, 59, 0.6)',
                    border: selectedGroup === group.label 
                      ? '1px solid rgba(255,255,255,0.5)' 
                      : '1px solid rgba(148, 163, 184, 0.2)',
                    borderRadius: '1rem',
                    padding: '1.5rem',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    position: 'relative',
                    overflow: 'hidden'
                  }}
                >
                  <div style={{ 
                    position: 'absolute', top: 0, left: 0, width: '4px', height: '100%', 
                    background: selectedGroup === group.label ? 'white' : `linear-gradient(to bottom, ${group.label.includes('IP') ? '#3b82f6' : group.label.includes('BP') ? '#10b981' : group.label.includes('USP') ? '#f59e0b' : '#6366f1'})`
                  }} />
                  <div style={{ fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>
                    {group.label}
                  </div>
                  <div style={{ fontSize: '2rem', fontWeight: 'bold' }}>{group.count}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    {((group.count / (data?.totalItems || 1)) * 100).toFixed(1)}%
                  </div>
                </div>
              ))}
            </div>

            {/* List Section */}
            <div style={{ background: 'rgba(30, 41, 59, 0.5)', borderRadius: '1rem', padding: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: '600', margin: 0 }}>
                  {selectedGroup ? `${selectedGroup} Items` : 'All Products'}
                  <span style={{ fontSize: '0.875rem', color: '#94a3b8', marginLeft: '0.75rem', fontWeight: 'normal' }}>
                    ({filteredItems.length})
                  </span>
                </h2>
                
                <input
                  type="text"
                  placeholder="🔍 Search product..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{
                    background: 'rgba(15, 23, 42, 0.5)',
                    border: '1px solid rgba(148, 163, 184, 0.2)',
                    padding: '0.75rem 1rem',
                    borderRadius: '0.5rem',
                    color: 'white',
                    width: '300px'
                  }}
                />

                <button
                  onClick={() => {
                    // @ts-ignore
                    import('xlsx').then(XLSX => {
                      const wb = XLSX.utils.book_new();
                      const ws = XLSX.utils.json_to_sheet(filteredItems.map(item => ({
                        'Product Code': item.code,
                        'Product Name': item.name,
                        'Pharmacopoeia': item.types.join('/'),
                        'Exported At': new Date().toLocaleString()
                      })));
                      XLSX.utils.book_append_sheet(wb, ws, 'Products');
                      XLSX.writeFile(wb, `Pharmacopoeia_Export_${selectedGroup || 'All'}.xlsx`);
                    });
                  }}
                  style={{
                    padding: '0.75rem 1.5rem',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: 'white',
                    border: 'none',
                    borderRadius: '0.5rem',
                    cursor: 'pointer',
                    fontWeight: '600',
                  }}
                >
                  📥 Export to Excel
                </button>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.2)', color: '#94a3b8', fontSize: '0.875rem' }}>
                      <th style={{ padding: '1rem' }}>Product Code</th>
                      <th style={{ padding: '1rem' }}>Product Name</th>
                      <th style={{ padding: '1rem' }}>Pharmacopoeia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((item, idx) => (
                      <tr key={`${item.code}-${idx}`} style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.05)', transition: 'background 0.1s' }} className="hover:bg-slate-800/50">
                        <td style={{ padding: '1rem', fontWeight: '600', fontFamily: 'monospace', color: '#60a5fa' }}>{item.code}</td>
                        <td style={{ padding: '1rem' }}>{item.name}</td>
                        <td style={{ padding: '1rem' }}>
                          <span style={{
                             padding: '0.25rem 0.75rem',
                             borderRadius: '9999px',
                             fontSize: '0.75rem',
                             background: 'rgba(255,255,255,0.1)',
                             color: item.types.join('/').includes('IP') ? '#93c5fd' : '#e2e8f0'
                          }}>
                            {item.types.join(' / ')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {/* Full list shown */}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
