import React, { useState, useEffect, useCallback, useMemo } from 'react'
import AdminSidebar from '../../components/admin/AdminSidebar'
import { useCustomerRequests } from '../../hooks/useCustomers'
import { api } from '../../utils/api'
import { getTokenByRole } from '../../utils/tokenUtils'
import { resolveFileUrl, resolveAvatarUrl, handleImageFallback, getDownloadUrl, isPdfUrl } from '../../utils/fileUrl'
import '../../pages/dashboard.css'
import './Requests.css'

const authAdmin = () => ({ Authorization: `Bearer ${getTokenByRole('admin')}` })
const fmt = n => Number(parseFloat(n)||0).toLocaleString('en-IN')

const LEAD_TYPES = {
  'Credit Card':   '💳 Credit Card',
  'Personal Loan': '💸 Personal Loan',
  'Business Loan': '🏦 Business Loan',
  'CIBIL':         '📊 CIBIL',
}

const PAGE_SIZE = 50

export default function Requests() {
  const { pending, all, pendingLoading, allLoading, reviewingId, error, msg, approve, reject } = useCustomerRequests()
  const [tab, setTab]           = useState('pending')
  const [section, setSection]   = useState('customers')
  const [lightbox, setLightbox] = useState(null)
  const [search, setSearch]     = useState('')
  const [page, setPage]         = useState(1)
  const [leads, setLeads]       = useState([])
  const [leadsLoading, setLeadsLoading] = useState(false)
  const [leadsMsg, setLeadsMsg] = useState('')

  const loadLeads = useCallback(() => {
    setLeadsLoading(true)
    api('/leads?status=new', { headers: authAdmin() })
      .then(d => { setLeads(d); setLeadsLoading(false) })
      .catch(() => setLeadsLoading(false))
  }, [])

  useEffect(() => { if (section === 'leads') loadLeads() }, [section, loadLeads])

  useEffect(() => { setPage(1) }, [tab, search])

  const updateLeadStatus = async (id, status) => {
    try {
      await api(`/leads/${id}`, { method: 'PATCH', headers: authAdmin(), body: JSON.stringify({ status }) })
      setLeadsMsg(`✅ Lead marked as ${status}`)
      setLeads(l => l.filter(x => x.id !== id))
    } catch (err) { alert(err.message) }
  }

  const baseRows = tab === 'pending' ? pending : all
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return baseRows
    return baseRows.filter(c =>
      c.name?.toLowerCase().includes(q) ||
      c.phone?.includes(q) ||
      c.pan?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q)
    )
  }, [baseRows, search])

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedRows = useMemo(
    () => rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [rows, safePage]
  )
  const activeLoading = tab === 'pending' ? pendingLoading : allLoading

  const statusStyle = s => ({
    padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, display: 'inline-block',
    background: s === 'approved' ? '#d1fae5' : s === 'rejected' ? '#fee2e2' : '#fef3c7',
    color:      s === 'approved' ? '#059669' : s === 'rejected' ? '#dc2626' : '#d97706',
  })

  return (
    <div className="dash-page">
      <AdminSidebar />
      <div className="dash-content">
        <div className="dash-topbar">
          <h1>{section === 'leads' ? '🎯 Lead Requests' : 'Customer Requests'}</h1>
          <div className="dash-topbar-right">
            <span className="dash-badge">🔔 {pending.length} Pending Customers</span>
            <span className="dash-badge" style={{ background: '#ede9fe', color: '#402070', marginLeft: 8 }}>🎯 {leads.length} New Leads</span>
          </div>
        </div>
        <div className="dash-main">

          {/* Section Toggle */}
          <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
            <button onClick={() => setSection('customers')}
              style={{ padding: '10px 24px', borderRadius: 10, border: 'none', fontWeight: 700, fontSize: 14, cursor: 'pointer',
                background: section === 'customers' ? 'linear-gradient(135deg,#402070,#c02040)' : '#f0f2f8',
                color: section === 'customers' ? '#fff' : '#64748b' }}>
              👥 Customer Requests ({pending.length})
            </button>
            <button onClick={() => setSection('leads')}
              style={{ padding: '10px 24px', borderRadius: 10, border: 'none', fontWeight: 700, fontSize: 14, cursor: 'pointer',
                background: section === 'leads' ? 'linear-gradient(135deg,#402070,#c02040)' : '#f0f2f8',
                color: section === 'leads' ? '#fff' : '#64748b' }}>
              🎯 Lead Requests ({leads.length})
            </button>
          </div>

          {/* ── CUSTOMERS ── */}
          {section === 'customers' && (
            <>
              {msg   && <div className="dash-alert dash-alert-success">✅ {msg}</div>}
              {error && <div className="dash-alert dash-alert-error">❌ {error}</div>}
              <div className="dash-tabs">
                <button className={`dash-tab ${tab === 'pending' ? 'active' : ''}`} onClick={() => setTab('pending')}>Pending ({pending.length})</button>
                <button className={`dash-tab ${tab === 'all'     ? 'active' : ''}`} onClick={() => setTab('all')}>All Requests ({all.length})</button>
              </div>
              <div className="dash-card">
                <div className="dash-card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <h2>{tab === 'pending' ? 'Pending Approvals' : `All Customer Requests (${rows.length})`}</h2>
                  <input
                    placeholder="🔍 Filter by name, phone, PAN, email..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    style={{ padding: '6px 12px', borderRadius: 8, border: '1.5px solid #e2e8f0', fontSize: 12, minWidth: 230, fontFamily: 'inherit' }}
                  />
                </div>
                <div className="dash-table-wrap">
                  {activeLoading ? <div className="dash-loading">Loading...</div> : rows.length === 0 ? (
                    <div className="dash-empty">No {tab === 'pending' ? 'pending' : ''} requests found</div>
                  ) : (
                    <table className="dash-table">
                      <thead>
                        <tr><th>Customer</th><th>Email</th><th>Phone</th><th>PAN</th><th>Aadhar</th><th>Address</th><th>DOB</th><th>Father Name</th><th>Acc No.</th><th>Branch</th><th>Source</th><th>Documents</th><th>Submitted By</th><th>Status</th><th>Actions</th></tr>
                      </thead>
                      <tbody>
                        {pagedRows.map(c => (
                          <tr key={c.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                {c.profile_image_url ? (
                                  <img src={resolveAvatarUrl(c.profile_image_url)} alt="" loading="lazy" style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover' }} />
                                ) : (
                                  <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>👤</div>
                                )}
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center' }}>
                                    <strong style={{ fontSize: 14, color: '#1e293b' }}>{c.name}</strong>
                                    {c.pan_verified && c.aadhar_verified && c.bank_verified && <span style={{ background: '#d1fae5', color: '#047857', fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 10, marginLeft: 6 }}>✓ KYC Verified</span>}
                                  </div>
                                  {c.cibil_score && <div style={{ fontSize: 11, color: c.cibil_score >= 750 ? '#10b981' : '#f59e0b', marginTop: 4, fontWeight: 700 }}>💳 CIBIL: {c.cibil_score}</div>}
                                </div>
                              </div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 500 }}>{c.email}</div>
                              {c.email && <div style={{ color: '#059669', fontSize: 10, fontWeight: 600, marginTop: 2 }}>✓ Verified</div>}
                            </td>
                            <td>
                              <div style={{ fontWeight: 500 }}>{c.phone}</div>
                              {c.phone && <div style={{ color: '#059669', fontSize: 10, fontWeight: 600, marginTop: 2 }}>✓ Verified</div>}
                            </td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{c.pan}</div>
                              {c.pan_verified && <div style={{ color: '#059669', fontSize: 10, fontWeight: 600, marginTop: 2 }}>✓ API Verified</div>}
                            </td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{c.aadhar}</div>
                              {c.aadhar_verified && <div style={{ color: '#059669', fontSize: 10, fontWeight: 600, marginTop: 2 }}>✓ API Verified</div>}
                              {c.aadhar_linked_mobile && <div style={{ fontSize: 10, color: '#6b7280', marginTop: 2 }}>📱 Linked: {c.aadhar_linked_mobile}</div>}
                            </td>
                            <td style={{ minWidth: 160, maxWidth: 220 }}>
                              {c.address ? (
                                <div style={{ fontSize: 12, lineHeight: 1.35, color: '#334155', wordBreak: 'break-word' }} title={c.address}>
                                  📍 {c.address}
                                </div>
                              ) : (
                                <span style={{ color: '#94a3b8' }}>—</span>
                              )}
                            </td>
                            <td>
                              <div style={{ fontWeight: 500 }}>{c.dob || '—'}</div>
                              {c.dob && c.aadhar_verified && <div style={{ color: '#059669', fontSize: 10, fontWeight: 600, marginTop: 2 }}>✓ Aadhaar Match</div>}
                            </td>
                            <td>
                              <div style={{ fontWeight: 500 }}>{c.father_name || '—'}</div>
                              {c.father_name && c.aadhar_verified && <div style={{ color: '#059669', fontSize: 10, fontWeight: 600, marginTop: 2 }}>✓ Aadhaar Match</div>}
                            </td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{c.acc_number}</div>
                              {c.bank_verified && <div style={{ color: '#059669', fontSize: 10, fontWeight: 600, marginTop: 2 }}>✓ Bank Verified</div>}
                            </td>
                            <td>{c.branch || '—'}</td>
                            <td>{c.source || '—'}</td>
                            <td>
                              <div className="req-doc-thumbs">
                                {c.aadhar_img_url
                                  ? <button className="req-doc-btn" onClick={() => setLightbox({ url: c.aadhar_img_url, label: `${c.name} — Aadhar` })}>🪪 Aadhar</button>
                                  : <span className="req-no-doc">No Aadhar</span>}
                                {c.pan_img_url
                                  ? <button className="req-doc-btn" onClick={() => setLightbox({ url: c.pan_img_url, label: `${c.name} — PAN` })}>🆔 PAN</button>
                                  : <span className="req-no-doc">No PAN</span>}
                                {c.card_front_img_url
                                  ? <button className="req-doc-btn" onClick={() => setLightbox({ url: c.card_front_img_url, label: `${c.name} — Card Front` })}>🏧 Card</button>
                                  : <span className="req-no-doc">No Card</span>}
                              </div>
                              {(c.referral_name || c.referral_phone) && (
                                <div style={{ marginTop: 6, fontSize: 11, color: '#6b7280', background: '#f0f2f8', borderRadius: 6, padding: '4px 8px' }}>
                                  👥 Ref: <strong>{c.referral_name || '—'}</strong>{c.referral_phone ? ` · ${c.referral_phone}` : ''}
                                </div>
                              )}
                            </td>
                            <td>{c.added_by_name}</td>
                            <td><span style={statusStyle(c.status)}>{c.status.charAt(0).toUpperCase() + c.status.slice(1)}</span></td>
                            <td>
                              {c.status === 'pending' ? (
                                <div style={{ display: 'flex', gap: 6 }}>
                                  <button
                                    className="dash-btn dash-btn-success dash-btn-sm"
                                    disabled={reviewingId === c.id}
                                    onClick={() => approve(c.id)}
                                  >
                                    {reviewingId === c.id ? '⏳ Processing...' : '✅ Approve'}
                                  </button>
                                  <button
                                    className="dash-btn dash-btn-danger dash-btn-sm"
                                    disabled={reviewingId === c.id}
                                    onClick={() => reject(c.id)}
                                  >
                                    ❌ Reject
                                  </button>
                                </div>
                              ) : (
                                <span style={{ fontSize: 12, color: '#888' }}>by {c.reviewed_by_name || '—'}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {totalPages > 1 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderTop: '1px solid #f1f5f9', fontSize: 12, color: '#64748b' }}>
                      <span>Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, rows.length)} of {rows.length}</span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button className="dash-btn dash-btn-sm" disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>← Prev</button>
                        <span style={{ alignSelf: 'center', fontWeight: 700, color: '#402070' }}>Page {safePage} / {totalPages}</span>
                        <button className="dash-btn dash-btn-sm" disabled={safePage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Next →</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ── LEADS ── */}
          {section === 'leads' && (
            <>
              {leadsMsg && <div className="dash-alert dash-alert-success" style={{ marginBottom: 16 }}>{leadsMsg}</div>}
              <div className="dash-card">
                <div className="dash-card-header">
                  <h2>🎯 New Lead Requests ({leads.length})</h2>
                  <button className="dash-btn" onClick={loadLeads} style={{ background: '#f0f2f8', color: '#402070', border: 'none', fontSize: 12 }}>🔄 Refresh</button>
                </div>
                <div className="dash-table-wrap">
                  {leadsLoading ? <div className="dash-loading">Loading...</div> : leads.length === 0 ? (
                    <div className="dash-empty">No new lead requests</div>
                  ) : (
                    <table className="dash-table">
                      <thead>
                        <tr><th>#</th><th>Customer</th><th>Mobile</th><th>Lead Type</th><th>Amount</th><th>Job Type</th><th>CIBIL</th><th>Location</th><th>Employee</th><th>Documents</th><th>Actions</th></tr>
                      </thead>
                      <tbody>
                        {leads.map(l => (
                          <tr key={l.id}>
                            <td style={{ fontFamily: 'monospace', color: '#402070', fontWeight: 700, fontSize: 11 }}>#{l.id}</td>
                            <td>
                              <strong>{l.cust_name}</strong>
                              {l.email && <div style={{ fontSize: 11, color: '#9ca3af' }}>{l.email}</div>}
                              {l.remarks && <div style={{ fontSize: 11, color: '#d97706', marginTop: 2 }}>📝 {l.remarks}</div>}
                            </td>
                            <td>
                              <a href={`tel:${l.mobile}`} style={{ color: '#059669', fontWeight: 700, textDecoration: 'none' }}>📞 {l.mobile}</a>
                            </td>
                            <td style={{ fontSize: 12 }}>{LEAD_TYPES[l.lead_type] || l.lead_type}</td>
                            <td style={{ color: '#059669', fontWeight: 700 }}>{l.required_amount > 0 ? `₹${fmt(l.required_amount)}` : '—'}</td>
                            <td style={{ fontSize: 12 }}>{l.job_type || '—'}</td>
                            <td style={{ fontSize: 13, fontWeight: 700, color: l.cibil_score >= 750 ? '#059669' : l.cibil_score >= 650 ? '#d97706' : l.cibil_score ? '#dc2626' : '#9ca3af' }}>
                              {l.cibil_score || '—'}
                            </td>
                            <td style={{ fontSize: 12 }}>{l.location || '—'}</td>
                            <td style={{ fontSize: 12 }}>
                              {l.employee_name || '—'}
                              <div style={{ fontSize: 11, color: '#9ca3af' }}>{l.branch || ''}</div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                {l.aadhar_url    && <a href={resolveFileUrl(l.aadhar_url)}    target="_blank" rel="noopener noreferrer" className="req-doc-btn">🪪 Aadhar</a>}
                                {l.pan_url       && <a href={resolveFileUrl(l.pan_url)}       target="_blank" rel="noopener noreferrer" className="req-doc-btn">🆔 PAN</a>}
                                {l.bank_stmt_url && <a href={resolveFileUrl(l.bank_stmt_url)} target="_blank" rel="noopener noreferrer" className="req-doc-btn">📊 Bank</a>}
                                {l.payslip_url   && <a href={resolveFileUrl(l.payslip_url)}   target="_blank" rel="noopener noreferrer" className="req-doc-btn">📄 Payslip</a>}
                                {!l.aadhar_url && !l.pan_url && !l.bank_stmt_url && !l.payslip_url && <span className="req-no-doc">None</span>}
                              </div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button className="dash-btn dash-btn-success dash-btn-sm" onClick={() => updateLeadStatus(l.id, 'in_process')}>🔵 Process</button>
                                <button className="dash-btn dash-btn-danger  dash-btn-sm" onClick={() => updateLeadStatus(l.id, 'rejected')}>❌ Reject</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {lightbox && (() => {
        const docUrl = resolveFileUrl(lightbox.url)
        return (
          <div className="req-lightbox" onClick={() => setLightbox(null)}>
            <div className="req-lightbox-box" onClick={e => e.stopPropagation()}>
              <div className="req-lightbox-header">
                <span>{lightbox.label}</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <a href={docUrl} target="_blank" rel="noopener noreferrer"
                    style={{ fontSize: 12, color: '#fff', textDecoration: 'underline', fontWeight: 600 }}>
                    Open ↗
                  </a>
                  <a href={getDownloadUrl(lightbox.url)} download
                    style={{ fontSize: 12, color: '#fff', textDecoration: 'none', fontWeight: 700, background: 'rgba(255,255,255,0.18)', padding: '3px 10px', borderRadius: 6 }}>
                    ⬇ Download
                  </a>
                  <button onClick={() => setLightbox(null)}>✕</button>
                </div>
              </div>
              {isPdfUrl(docUrl) ? (
                <iframe src={docUrl} title={lightbox.label} style={{ width: '100%', height: '70vh', border: 'none', background: '#fff' }} />
              ) : (
                <img
                  src={docUrl}
                  alt={lightbox.label}
                  className="req-lightbox-img"
                  onError={(e) => {
                    handleImageFallback(e, lightbox.url, (img) => {
                      img.style.display = 'none'
                      const msg = img.nextElementSibling
                      if (msg) msg.style.display = 'block'
                    })
                  }}
                />
              )}
              <div style={{ display: 'none', padding: 28, textAlign: 'center', color: '#dc2626', fontSize: 13 }}>
                ⚠️ Unable to load preview from S3. Try clicking{' '}
                <a href={docUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#402070', fontWeight: 700 }}>Open ↗</a>{' '}
                or verify IAM `s3:GetObject` permission on bucket `moneyspotfintech`.
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
