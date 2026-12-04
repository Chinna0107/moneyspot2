import React, { useState, useEffect, useMemo } from 'react'
import * as XLSX from 'xlsx'
import Sidebar from '../../components/superadmin/Sidebar'
import { api } from '../../utils/api'
import { getTokenByRole } from '../../utils/tokenUtils'
import { useBranches } from '../../hooks/useSuperAdmin'
import { useSuperAdminCustomers } from '../../hooks/useLeads'
import { resolveFileUrl, handleImageFallback, getDownloadUrl, isPdfUrl } from '../../utils/fileUrl'
import CustomerHeader from '../../components/shared/CustomerHeader'
import { getCustomerTier } from '../../utils/tierUtils'
import { getActivityStatus } from '../../utils/customerBehaviorUtils'
import '../../pages/employee/CustomerInfo.css'
import './superadmin.css'
import './Dashboard.css'
import '../../pages/dashboard.css'

const auth = () => ({ Authorization: `Bearer ${getTokenByRole('superadmin')}` })
const fmt    = n => Number(parseFloat(n)||0).toLocaleString('en-IN')
const fmtVal = n => { const v = parseFloat(n)||0; if (v >= 100000) return `₹${(v/100000).toFixed(1)}L`; if (v >= 1000) return `₹${(v/1000).toFixed(1)}K`; return `₹${fmt(v)}` }

const STATUS_STYLE = {
  approved: { bg: '#d1fae5', color: '#059669' },
  pending:  { bg: '#fef3c7', color: '#d97706' },
  rejected: { bg: '#fee2e2', color: '#dc2626' },
}

const SA_PAGE_SIZE = 50

export default function SuperAdminCustomers() {
  const [branch, setBranch]       = useState('')
  const [status, setStatus]       = useState('')
  const [search, setSearch]       = useState('')
  const [tierFilter, setTierFilter] = useState('')
  const [volumeFilter, setVolumeFilter] = useState('')
  const [sortOption, setSortOption] = useState('date-desc')
  const [page, setPage]           = useState(1)
  const [viewCustomer, setViewCustomer] = useState(null)
  const [viewTxns, setViewTxns]   = useState([])
  const [txnLoading, setTxnLoading] = useState(false)
  const [lightbox, setLightbox]   = useState(null)
  const [tagMsg, setTagMsg]       = useState('')
  const [tagging, setTagging]     = useState(false)
  const { branches }              = useBranches()
  const { customers, stats, branchStats, loading, load } = useSuperAdminCustomers(branch, status, search)

  const downloadImage = (url, filename) => {
    const dlUrl = getDownloadUrl(url)
    if (!dlUrl) return
    const a = document.createElement('a')
    a.href = dlUrl
    a.download = filename || 'document'
    a.rel = 'noopener noreferrer'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const openCustomer = async (c) => {
    setViewCustomer(c)
    setTagMsg('')
    setTxnLoading(true)
    try {
      const txns = await api(`/master/transactions?customer_id=${c.id}`, { headers: auth() })
      setViewTxns(Array.isArray(txns) ? txns : [])
    } catch { setViewTxns([]) }
    setTxnLoading(false)
  }

  const applyTag = async (tag) => {
    setTagging(true); setTagMsg('')
    try {
      const r = await api(`/customers/${viewCustomer.id}/tag`, {
        method: 'PATCH', headers: auth(),
        body: JSON.stringify({ tag }),
      })
      setViewCustomer(v => ({ ...v, tag: r.customer.tag }))
      setTagMsg(r.message)
      load()
    } catch (e) { setTagMsg('Error: ' + e.message) }
    setTagging(false)
  }

  const filteredCustomers = useMemo(() => customers.filter(c => {
    const amt = parseFloat(c.total_amount) || 0;
    if (tierFilter && !getCustomerTier(amt).label.includes(tierFilter)) return false;
    if (volumeFilter === '0-50k' && amt >= 50000) return false;
    if (volumeFilter === '50k-2L' && (amt < 50000 || amt >= 200000)) return false;
    if (volumeFilter === '2L-5L' && (amt < 200000 || amt >= 500000)) return false;
    if (volumeFilter === '5L-10L' && (amt < 500000 || amt >= 1000000)) return false;
    if (volumeFilter === '10L-50L' && (amt < 1000000 || amt >= 5000000)) return false;
    if (volumeFilter === '50L+' && amt < 5000000) return false;
    return true;
  }).sort((a, b) => {
    switch (sortOption) {
      case 'date-asc': return new Date(a.created_at) - new Date(b.created_at);
      case 'date-desc': return new Date(b.created_at) - new Date(a.created_at);
      case 'vol-desc': return (parseFloat(b.total_amount) || 0) - (parseFloat(a.total_amount) || 0);
      case 'vol-asc': return (parseFloat(a.total_amount) || 0) - (parseFloat(b.total_amount) || 0);
      case 'name-asc': return (a.name || '').localeCompare(b.name || '');
      case 'name-desc': return (b.name || '').localeCompare(a.name || '');
      default: return 0;
    }
  }), [customers, tierFilter, volumeFilter, sortOption]);

  useEffect(() => { setPage(1) }, [branch, status, search, tierFilter, volumeFilter, sortOption])

  const totalPages = Math.max(1, Math.ceil(filteredCustomers.length / SA_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedCustomers = useMemo(
    () => filteredCustomers.slice((safePage - 1) * SA_PAGE_SIZE, safePage * SA_PAGE_SIZE),
    [filteredCustomers, safePage]
  )

  const exportExcel = () => {
    if (!filteredCustomers.length) return alert('No customers to export')
    const rows = filteredCustomers.map(c => ({
      'Name':              c.name || '',
      'Phone':             c.phone || '',
      'Email':             c.email || '',
      'PAN':               c.pan || '',
      'Aadhar':            c.aadhar || '',
      'Account No':        c.acc_number || '',
      'Branch':            c.branch || '',
      'Tier':              getCustomerTier(c.total_amount).label.replace(/[^\w\s]/g, '').trim(),
      'Activity Status':   getActivityStatus(c, []).label,
      'Source':            c.source || '',
      'Coins':             c.coins ?? 0,
      'Status':            c.status || '',
      'Tag':               c.tag || '',
      'Added By':          c.added_by_name || '',
      'Transactions':      c.txn_count || 0,
      'Lifetime Volume (₹)': parseFloat(c.total_amount) || 0,
      'Joined Date':       new Date(c.created_at).toLocaleDateString('en-IN'),
    }))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Customers')
    XLSX.writeFile(wb, `customers_${new Date().toISOString().split('T')[0]}.xlsx`)
  }

  const exportPDF = () => {
    if (!filteredCustomers.length) return alert('No customers to export')
    const dateStr = new Date().toLocaleDateString('en-IN')
    const rows = filteredCustomers.map((c, i) => {
      const tier     = getCustomerTier(c.total_amount)
      const activity = getActivityStatus(c, [])
      return `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${c.name}</strong><br/><span style="color:#64748b;font-size:11px">${c.email || ''}</span></td>
        <td>${c.phone || '—'}</td>
        <td style="font-family:monospace">${c.pan || '—'}</td>
        <td>${c.branch || '—'}</td>
        <td><span style="background:${tier.bg};color:${tier.color};padding:2px 8px;border-radius:20px;font-size:10px;font-weight:700;white-space:nowrap">${tier.label.replace(/[^\w\s]/g, '').trim()}</span></td>
        <td><span style="background:${activity.bg};color:${activity.color};padding:2px 8px;border-radius:20px;font-size:10px;font-weight:700;white-space:nowrap">${activity.icon} ${activity.label}</span></td>
        <td>${c.source || '—'}</td>
        <td style="color:#b8860b;font-weight:700">🪙 ${c.coins ?? 0}</td>
        <td>${c.txn_count || 0}</td>
        <td style="color:#059669;font-weight:700;font-size:12px">₹${fmt(c.total_amount || 0)}</td>
        <td><span style="background:${STATUS_STYLE[c.status]?.bg || '#f1f5f9'};color:${STATUS_STYLE[c.status]?.color || '#64748b'};padding:2px 8px;border-radius:20px;font-size:11px;font-weight:700">${c.status}</span></td>
        <td style="font-size:11px;color:#64748b">${new Date(c.created_at).toLocaleDateString('en-IN')}</td>
      </tr>`
    }).join('')
    const html = `<html><head><title>Customers Export</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 24px; color: #1a0a2e; }
        h2   { color: #402070; margin-bottom: 4px; }
        p    { color: #64748b; font-size: 12px; margin: 0 0 16px; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; }
        th { background: #402070; color: #fff; padding: 8px 10px; text-align: left; font-size: 10px; }
        td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
        tr:nth-child(even) td { background: #f8fafc; }
      </style></head><body>
      <h2>👥 MoneySpot — Customers Report</h2>
      <p>Exported on ${dateStr} · ${filteredCustomers.length} customers${branch ? ` · Branch: ${branch}` : ''}${status ? ` · Status: ${status}` : ''}${tierFilter ? ` · Tier: ${tierFilter}` : ''}${volumeFilter ? ` · Vol: ${volumeFilter}` : ''}</p>
      <table>
        <thead><tr><th>#</th><th>Name</th><th>Phone</th><th>PAN</th><th>Branch</th><th>Tier</th><th>Activity</th><th>Source</th><th>Coins</th><th>Txns</th><th>Lifetime Volume</th><th>Status</th><th>Joined</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      </body></html>`
    const w = window.open('', '_blank')
    w.document.write(html)
    w.document.close()
    w.focus()
    setTimeout(() => { w.print(); w.close() }, 400)
  }

  return (
    <div className="sa-page">
      <Sidebar />
      <div className="sa-content">
        <div className="dash-topbar">
          <div>
            <h1 className="dash-topbar-title">👥 Customers — All Branches</h1>
            <p className="dash-topbar-sub">KYC database · Branch-wise view</p>
          </div>
        </div>

        <div className="dash-main">

          {/* ── Stats ── */}
          <div className="dash-stats-row" style={{ marginBottom: 20 }}>
            {[
              { label: 'Total Customers', value: fmt(stats.total    ?? 0), color: '#402070', icon: '👥' },
              { label: 'Approved',        value: fmt(stats.approved ?? 0), color: '#059669', icon: '✅' },
              { label: 'Pending KYC',     value: fmt(stats.pending  ?? 0), color: '#d97706', icon: '⏳' },
              { label: 'Rejected',        value: fmt(stats.rejected ?? 0), color: '#dc2626', icon: '❌' },
            ].map(s => (
              <div key={s.label} className="dash-stat" style={{ '--c': s.color, cursor: 'pointer' }}
                onClick={() => setStatus(status === s.label.toLowerCase().split(' ')[0] ? '' : s.label.toLowerCase().split(' ')[0])}>
                <div style={{ fontSize: 22 }}>{s.icon}</div>
                <div className="dash-stat-body">
                  <span className="dash-stat-label">{s.label}</span>
                  <span className="dash-stat-value" style={{ color: s.color }}>{loading ? '—' : s.value}</span>
                </div>
              </div>
            ))}
          </div>

          {/* ── Branch Stats ── */}
          {branchStats.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12, marginBottom: 20 }}>
              {branchStats.map(b => (
                <div key={b.branch} className="sa-card" style={{ cursor: 'pointer', border: branch === b.branch ? '2px solid #402070' : '2px solid transparent' }}
                  onClick={() => setBranch(branch === b.branch ? '' : b.branch)}>
                  <div className="sa-card-body" style={{ padding: '14px 16px' }}>
                    <div style={{ fontWeight: 800, color: '#1a0a2e', fontSize: 15, marginBottom: 8 }}>🏦 {b.branch || 'Unknown'}</div>
                    <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
                      <span style={{ color: '#64748b' }}>Total: <strong style={{ color: '#402070' }}>{b.total}</strong></span>
                      <span style={{ color: '#059669' }}>✅ {b.approved}</span>
                      <span style={{ color: '#d97706' }}>⏳ {b.pending}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── Filters ── */}
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
              <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }}>🔍</span>
              <input placeholder="Search name, phone, PAN, email..."
                value={search} onChange={e => setSearch(e.target.value)}
                style={{ width: '100%', paddingLeft: 32, paddingRight: 12, paddingTop: 9, paddingBottom: 9, borderRadius: 8, border: '1.5px solid #e2e8f0', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
              {search && <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}>✕</button>}
            </div>
            <select value={branch} onChange={e => setBranch(e.target.value)}
              style={{ padding: '9px 12px', borderRadius: 8, border: '1.5px solid #e2e8f0', fontSize: 13, fontFamily: 'inherit' }}>
              <option value="">All Branches</option>
              {branches.map(b => <option key={b.id} value={b.name}>{b.name}</option>)}
            </select>
            <select value={status} onChange={e => setStatus(e.target.value)}
              style={{ padding: '9px 12px', borderRadius: 8, border: '1.5px solid #e2e8f0', fontSize: 13, fontFamily: 'inherit' }}>
              <option value="">All Status</option>
              <option value="approved">✅ Approved</option>
              <option value="pending">⏳ Pending</option>
              <option value="rejected">❌ Rejected</option>
            </select>
            <select value={tierFilter} onChange={e => setTierFilter(e.target.value)}
              style={{ padding: '9px 12px', borderRadius: 8, border: '1.5px solid #e2e8f0', fontSize: 13, fontFamily: 'inherit' }}>
              <option value="">All Tiers</option>
              <option value="Elite Plus">🏆 Elite Plus</option>
              <option value="Elite">👑 Elite</option>
              <option value="Platinum">💜 Platinum</option>
              <option value="Premium">💎 Premium</option>
              <option value="Gold">🥇 Gold</option>
              <option value="Silver">⭐ Silver</option>
              <option value="Regular">🔵 Regular</option>
              <option value="Starter">🌱 Starter</option>
            </select>
            <select value={volumeFilter} onChange={e => setVolumeFilter(e.target.value)}
              style={{ padding: '9px 12px', borderRadius: 8, border: '1.5px solid #e2e8f0', fontSize: 13, fontFamily: 'inherit' }}>
              <option value="">Any Volume</option>
              <option value="0-50k">&lt; ₹50K</option>
              <option value="50k-2L">₹50K - ₹2L</option>
              <option value="2L-5L">₹2L - ₹5L</option>
              <option value="5L-10L">₹5L - ₹10L</option>
              <option value="10L-50L">₹10L - ₹50L</option>
              <option value="50L+">&ge; ₹50L</option>
            </select>
            <select value={sortOption} onChange={e => setSortOption(e.target.value)}
              style={{ padding: '9px 12px', borderRadius: 8, border: '1.5px solid #e2e8f0', fontSize: 13, fontFamily: 'inherit' }}>
              <option value="date-desc">Sort: Newest First</option>
              <option value="date-asc">Sort: Oldest First</option>
              <option value="vol-desc">Sort: Highest Volume</option>
              <option value="vol-asc">Sort: Lowest Volume</option>
              <option value="name-asc">Sort: Name (A-Z)</option>
              <option value="name-desc">Sort: Name (Z-A)</option>
            </select>
            <button className="sa-btn sa-btn-primary sa-btn-sm" onClick={load}>🔍 Search</button>
            {(branch || status || search || tierFilter || volumeFilter || sortOption !== 'date-desc') && (
              <button onClick={() => { setBranch(''); setStatus(''); setSearch(''); setTierFilter(''); setVolumeFilter(''); setSortOption('date-desc'); }}
                style={{ padding: '9px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: '#f8fafc', color: '#64748b', fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
                ✕ Clear
              </button>
            )}
            
            {/* Export Buttons */}
            <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
              <button
                onClick={exportExcel}
                disabled={loading}
                style={{ padding: '9px 14px', borderRadius: 8, border: 'none', background: loading ? '#9ca3af' : '#059669', color: '#fff', fontSize: 13, cursor: loading ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontWeight: 700 }}>
                📊 Export Excel
              </button>
              <button
                onClick={exportPDF}
                disabled={loading}
                style={{ padding: '9px 14px', borderRadius: 8, border: 'none', background: loading ? '#9ca3af' : '#dc2626', color: '#fff', fontSize: 13, cursor: loading ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontWeight: 700 }}>
                📄 Export PDF
              </button>
            </div>
          </div>


          {/* ── Table ── */}
          <div className="sa-card">
            <div className="sa-card-header">
              <h2>Customers ({filteredCustomers.length})</h2>
              <span style={{ fontSize: 12, color: '#9ca3af' }}>Click row to view full details</span>
            </div>
            <div className="sa-table-wrap">
              {loading ? <div className="dash-loading">Loading...</div> : filteredCustomers.length === 0 ? (
                <div className="sa-empty">No customers found</div>
              ) : (
                <table className="sa-table">
                  <thead>
                    <tr><th>Name</th><th>Phone</th><th>PAN</th><th>Branch</th><th>Tier</th><th>Activity</th><th>Source</th><th>Coins</th><th>Documents</th><th>Added By</th><th>Txns</th><th>Total Amount</th><th>Status</th><th>Date</th></tr>
                  </thead>
                  <tbody>
                    {pagedCustomers.map(c => {
                      const ss = STATUS_STYLE[c.status] || STATUS_STYLE.pending
                      return (
                        <tr key={c.id} onClick={() => openCustomer(c)} style={{ cursor: 'pointer' }}
                          onMouseEnter={e => e.currentTarget.style.background = '#f8f9ff'}
                          onMouseLeave={e => e.currentTarget.style.background = ''}>
                          <td>
                            <strong>{c.name}</strong>
                            <div style={{ fontSize: 11, color: '#9ca3af' }}>{c.email}</div>
                            {c.tag && (
                              <span style={{ background: c.tag === 'fraud' ? '#fee2e2' : c.tag === 'blacklisted' ? '#1f2937' : '#fef3c7', color: c.tag === 'fraud' ? '#dc2626' : c.tag === 'blacklisted' ? '#fff' : '#d97706', fontSize: 10, fontWeight: 800, padding: '1px 7px', borderRadius: 20, display: 'inline-block', marginTop: 3 }}>
                                ⚠️ {c.tag.toUpperCase()}
                              </span>
                            )}
                          </td>
                          <td>
                            <a href={`tel:${c.phone}`} onClick={e => e.stopPropagation()}
                              style={{ color: '#059669', fontWeight: 700, textDecoration: 'none' }}>📞 {c.phone}</a>
                          </td>
                          <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{c.pan}</td>
                          <td><span style={{ background: '#ede9fe', color: '#402070', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>{c.branch || '—'}</span></td>
                          <td>{
                            (() => { const t = getCustomerTier(c.total_amount); return <span style={{ background: t.bg, color: t.color, padding: '3px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>{t.label}</span> })()
                          }</td>
                          <td>{
                            (() => { const a = getActivityStatus(c, []); return <span style={{ background: a.bg, color: a.color, padding: '3px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 3 }}>{a.icon} {a.label}</span> })()
                          }</td>
                          <td style={{ fontSize: 12 }}>{c.source || '—'}</td>
                          <td style={{ fontWeight: 700, color: '#d4af37', fontSize: 13 }}>🪙 {c.coins ?? 0}</td>
                          <td>
                            <div className="ci-doc-thumbs">
                              {c.aadhar_img_url
                                ? isPdfUrl(c.aadhar_img_url)
                                  ? <button className="ci-doc-pdf" onClick={e => { e.stopPropagation(); setLightbox({ url: c.aadhar_img_url, label: `${c.name} — Aadhar` }) }}>📄</button>
                                  : <img src={resolveFileUrl(c.aadhar_img_url)} alt="Aadhar" className="ci-thumb" title="Aadhar" loading="lazy" onClick={e => { e.stopPropagation(); setLightbox({ url: c.aadhar_img_url, label: `${c.name} — Aadhar` }) }} />
                                : <span className="ci-no-doc">No Aadhar</span>}
                              {c.pan_img_url
                                ? isPdfUrl(c.pan_img_url)
                                  ? <button className="ci-doc-pdf" onClick={e => { e.stopPropagation(); setLightbox({ url: c.pan_img_url, label: `${c.name} — PAN` }) }}>📄</button>
                                  : <img src={resolveFileUrl(c.pan_img_url)} alt="PAN" className="ci-thumb" title="PAN" loading="lazy" onClick={e => { e.stopPropagation(); setLightbox({ url: c.pan_img_url, label: `${c.name} — PAN` }) }} />
                                : <span className="ci-no-doc">No PAN</span>}
                              {c.card_front_img_url
                                ? isPdfUrl(c.card_front_img_url)
                                  ? <button className="ci-doc-pdf" onClick={e => { e.stopPropagation(); setLightbox({ url: c.card_front_img_url, label: `${c.name} — Card Front` }) }}>📄</button>
                                  : <img src={resolveFileUrl(c.card_front_img_url)} alt="Card" className="ci-thumb" title="Card Front" loading="lazy" onClick={e => { e.stopPropagation(); setLightbox({ url: c.card_front_img_url, label: `${c.name} — Card Front` }) }} />
                                : <span className="ci-no-doc">No Card</span>}
                            </div>
                          </td>
                          <td style={{ fontSize: 12 }}>{c.added_by_name || '—'}</td>
                          <td style={{ fontWeight: 700, color: '#402070', textAlign: 'center' }}>{c.txn_count || 0}</td>
                          <td style={{ color: '#059669', fontWeight: 700 }}>{c.total_amount > 0 ? fmtVal(c.total_amount) : '—'}</td>
                          <td><span style={{ background: ss.bg, color: ss.color, padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>{c.status}</span></td>
                          <td style={{ fontSize: 12, color: '#64748b' }}>{new Date(c.created_at).toLocaleDateString('en-IN')}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
              {totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderTop: '1px solid #f1f5f9', fontSize: 12, color: '#64748b' }}>
                  <span>Showing {(safePage - 1) * SA_PAGE_SIZE + 1}–{Math.min(safePage * SA_PAGE_SIZE, filteredCustomers.length)} of {filteredCustomers.length}</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="sa-btn sa-btn-sm" disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>← Prev</button>
                    <span style={{ alignSelf: 'center', fontWeight: 700, color: '#402070' }}>Page {safePage} / {totalPages}</span>
                    <button className="sa-btn sa-btn-sm" disabled={safePage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Next →</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Customer Detail Modal ── */}
      {viewCustomer && (
        <div onClick={() => setViewCustomer(null)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 700, maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 64px rgba(0,0,0,0.2)' }}>

            {/* Header */}
            <div style={{ background: 'linear-gradient(135deg,#1a0a2e,#402070,#c02040)', padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexShrink: 0 }}>
              <div style={{ flex: 1 }}>
                <CustomerHeader customer={viewCustomer} txns={viewTxns} dark={true} style={{ marginBottom: 12 }} />
                <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12 }}>🏦 {viewCustomer.branch || '—'} · Added by {viewCustomer.added_by_name}</div>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <a href={`tel:${viewCustomer.phone}`}
                  style={{ padding: '8px 16px', background: '#25D366', color: '#fff', borderRadius: 8, fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>📞 Call</a>
                <button onClick={() => setViewCustomer(null)}
                  style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: 32, height: 32, borderRadius: '50%', cursor: 'pointer', fontSize: 16 }}>✕</button>
              </div>
            </div>

            <div style={{ overflowY: 'auto', padding: 24 }}>

              {/* KYC Details */}
              <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>KYC Details</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 20 }}>
                {[
                  { label: 'Phone',      value: viewCustomer.phone      || '—' },
                  { label: 'Email',      value: viewCustomer.email      || '—' },
                  { label: 'Coins',      value: `🪙 ${viewCustomer.coins ?? 0}`, color: '#d4af37' },
                  { label: 'PAN',        value: viewCustomer.pan        || '—' },
                  { label: 'Aadhar',     value: viewCustomer.aadhar ? viewCustomer.aadhar.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3') : '—' },
                  { label: 'Account No', value: viewCustomer.acc_number || '—' },
                  { label: 'Branch',     value: viewCustomer.branch     || '—' },
                  { label: 'Source',     value: viewCustomer.source     || '—' },
                  { label: 'Status',     value: viewCustomer.status,    color: STATUS_STYLE[viewCustomer.status]?.color },
                  { label: 'Added',      value: new Date(viewCustomer.created_at).toLocaleDateString('en-IN') },
                  { label: 'Added By',   value: viewCustomer.added_by_name   || '—' },
                  { label: 'Reviewed By',value: viewCustomer.reviewed_by_name || '—' },
                ].map(f => (
                  <div key={f.label} style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px' }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>{f.label}</div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: f.color || '#1a0a2e' }}>{f.value}</div>
                  </div>
                ))}
              </div>

              {/* Tag Management */}
              <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>Customer Tag</div>
              <div style={{ marginBottom: 20 }}>
                {viewCustomer.tag && (
                  <div style={{ background: viewCustomer.tag === 'fraud' ? '#fee2e2' : viewCustomer.tag === 'blacklisted' ? '#1f2937' : '#fef3c7', color: viewCustomer.tag === 'fraud' ? '#dc2626' : viewCustomer.tag === 'blacklisted' ? '#fff' : '#d97706', borderRadius: 10, padding: '10px 14px', fontWeight: 800, fontSize: 14, marginBottom: 10 }}>
                    ⚠️ Current Tag: {viewCustomer.tag.toUpperCase()}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {['fraud', 'blacklisted', 'suspicious', 'vip'].map(t => (
                    <button key={t} disabled={tagging} onClick={() => applyTag(t)}
                      style={{ padding: '7px 16px', borderRadius: 20, border: '2px solid', fontWeight: 700, fontSize: 12, cursor: 'pointer', transition: 'all 0.15s',
                        borderColor: t === 'fraud' ? '#dc2626' : t === 'blacklisted' ? '#1f2937' : t === 'suspicious' ? '#d97706' : '#059669',
                        background: viewCustomer.tag === t ? (t === 'fraud' ? '#dc2626' : t === 'blacklisted' ? '#1f2937' : t === 'suspicious' ? '#d97706' : '#059669') : '#fff',
                        color: viewCustomer.tag === t ? '#fff' : (t === 'fraud' ? '#dc2626' : t === 'blacklisted' ? '#1f2937' : t === 'suspicious' ? '#d97706' : '#059669'),
                      }}>
                      {t === 'fraud' ? '🚨 Fraud' : t === 'blacklisted' ? '⛔ Blacklisted' : t === 'suspicious' ? '⚠️ Suspicious' : '👑 VIP'}
                    </button>
                  ))}
                  {viewCustomer.tag && (
                    <button disabled={tagging} onClick={() => applyTag(null)}
                      style={{ padding: '7px 16px', borderRadius: 20, border: '2px solid #e2e8f0', background: '#f8fafc', color: '#64748b', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                      ✕ Clear Tag
                    </button>
                  )}
                </div>
                {tagMsg && <div style={{ marginTop: 8, fontSize: 12, color: tagMsg.startsWith('Error') ? '#dc2626' : '#059669', fontWeight: 600 }}>{tagMsg}</div>}
              </div>

              {/* Documents */}
              {(viewCustomer.aadhar_img_url || viewCustomer.pan_img_url || viewCustomer.card_front_img_url) && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>Documents</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 12, marginBottom: 20 }}>
                    {[{ url: viewCustomer.aadhar_img_url, label: 'Aadhar Card', icon: '🪪', key: 'aadhar' },
                      { url: viewCustomer.pan_img_url,        label: 'PAN Card',    icon: '🆔', key: 'pan' },
                      { url: viewCustomer.card_front_img_url, label: 'Card Front',  icon: '🏧', key: 'card' },
                    ].filter(d => d.url).map(d => {
                      const resolvedUrl = resolveFileUrl(d.url)
                      return (
                      <div key={d.key} style={{ background: '#f8fafc', borderRadius: 12, overflow: 'hidden', border: '1.5px solid #e2e8f0' }}>
                        {/* Preview */}
                        <div style={{ position: 'relative' }}>
                          {isPdfUrl(resolvedUrl) ? (
                            <div onClick={() => setLightbox({ url: d.url, label: `${viewCustomer.name} — ${d.label}`, filename: `${viewCustomer.name}_${d.key}` })}
                              style={{ height: 120, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#402070', cursor: 'pointer', gap: 4 }}>
                              <span style={{ fontSize: 30 }}>📄</span>
                              <span style={{ fontSize: 11, fontWeight: 700 }}>View PDF</span>
                            </div>
                          ) : (
                            <img src={resolvedUrl} alt={d.label}
                              onClick={() => setLightbox({ url: d.url, label: `${viewCustomer.name} — ${d.label}`, filename: `${viewCustomer.name}_${d.key}` })}
                              onError={e => handleImageFallback(e, d.url)}
                              style={{ width: '100%', height: 120, objectFit: 'cover', cursor: 'pointer', display: 'block', transition: 'opacity 0.2s' }}
                              onMouseEnter={e => e.currentTarget.style.opacity = '0.85'}
                              onMouseLeave={e => e.currentTarget.style.opacity = '1'}
                            />
                          )}
                        </div>
                        {/* Label + actions */}
                        <div style={{ padding: '8px 10px' }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: '#402070', marginBottom: 6 }}>{d.icon} {d.label}</div>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              onClick={() => setLightbox({ url: d.url, label: `${viewCustomer.name} — ${d.label}`, filename: `${viewCustomer.name}_${d.key}` })}
                              style={{ flex: 1, padding: '5px 0', borderRadius: 6, border: '1.5px solid rgba(64,32,112,0.2)', background: '#fff', color: '#402070', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                              🔍 View
                            </button>
                            <button
                              onClick={() => downloadImage(d.url, `${viewCustomer.name}_${d.key}`)}
                              style={{ flex: 1, padding: '5px 0', borderRadius: 6, border: 'none', background: 'linear-gradient(135deg,#402070,#c02040)', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                              ⬇ Download
                            </button>
                          </div>
                        </div>
                      </div>
                    )})}
                  </div>
                </>
              )}

              {/* Transaction Summary */}
              <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>
                Transaction History ({viewCustomer.txn_count || 0} txns · {fmtVal(viewCustomer.total_amount || 0)} total)
              </div>
              {txnLoading ? (
                <div style={{ textAlign: 'center', padding: 20, color: '#9ca3af' }}>⏳ Loading transactions...</div>
              ) : viewTxns.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 20, color: '#9ca3af', fontSize: 13 }}>No transactions found</div>
              ) : (
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: '#f8fafc' }}>
                        <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, color: '#64748b', fontSize: 11 }}>Date</th>
                        <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, color: '#64748b', fontSize: 11 }}>Service</th>
                        <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, color: '#64748b', fontSize: 11 }}>Platform</th>
                        <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: '#64748b', fontSize: 11 }}>Amount</th>
                        <th style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: '#64748b', fontSize: 11 }}>Profit</th>
                        <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 700, color: '#64748b', fontSize: 11 }}>Employee</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewTxns.map((t, i) => (
                        <tr key={t.id} style={{ borderTop: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                          <td style={{ padding: '8px 12px', color: '#64748b' }}>{new Date(t.created_at).toLocaleDateString('en-IN')}</td>
                          <td style={{ padding: '8px 12px', fontWeight: 600 }}>{t.service_type}</td>
                          <td style={{ padding: '8px 12px', color: '#64748b' }}>{t.platform || '—'}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right', color: '#059669', fontWeight: 700 }}>₹{fmt(t.amount)}</td>
                          <td style={{ padding: '8px 12px', textAlign: 'right', color: '#d4af37', fontWeight: 700 }}>₹{fmt(t.profit || 0)}</td>
                          <td style={{ padding: '8px 12px', color: '#64748b', fontSize: 11 }}>{t.employee_name || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: '#f0f2f8', fontWeight: 800, borderTop: '2px solid #e2e8f0' }}>
                        <td colSpan={3} style={{ padding: '8px 12px', color: '#402070' }}>Total ({viewTxns.length} txns)</td>
                        <td style={{ padding: '8px 12px', textAlign: 'right', color: '#059669' }}>₹{fmt(viewTxns.reduce((s, t) => s + parseFloat(t.amount || 0), 0))}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'right', color: '#d4af37' }}>₹{fmt(viewTxns.reduce((s, t) => s + parseFloat(t.profit || 0), 0))}</td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>

            <div style={{ padding: '14px 24px', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end', flexShrink: 0 }}>
              <button onClick={() => setViewCustomer(null)}
                style={{ padding: '10px 24px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#402070,#c02040)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {lightbox && (() => {
        const docUrl = resolveFileUrl(lightbox.url)
        return (
          <div className="ci-lightbox" onClick={() => setLightbox(null)}>
            <div className="ci-lightbox-box" onClick={e => e.stopPropagation()}>
              <div className="ci-lightbox-header">
                <span>{lightbox.label}</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <a href={docUrl} target="_blank" rel="noopener noreferrer"
                    style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', padding: '4px 10px', borderRadius: 6, fontSize: 12, fontWeight: 700, textDecoration: 'none' }}>
                    Open ↗
                  </a>
                  <button
                    onClick={() => downloadImage(lightbox.url, lightbox.filename || lightbox.label)}
                    style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', padding: '4px 12px', borderRadius: 6, cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'inherit' }}>
                    ⬇ Download
                  </button>
                  <button onClick={() => setLightbox(null)}>✕</button>
                </div>
              </div>
              {isPdfUrl(docUrl) ? (
                <iframe src={docUrl} title={lightbox.label} style={{ width: '100%', height: '70vh', border: 'none', background: '#fff' }} />
              ) : (
                <img src={docUrl} alt={lightbox.label} onError={e => handleImageFallback(e, lightbox.url)} className="ci-lightbox-img" />
              )}
            </div>
          </div>
        )
      })()}
    </div>
  )
}
