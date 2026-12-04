import React, { useState, useEffect, useMemo } from 'react'
import AdminSidebar from '../../components/admin/AdminSidebar'
import { useCustomerRequests } from '../../hooks/useCustomers'
import { api } from '../../utils/api'
import { getTokenByRole } from '../../utils/tokenUtils'
import config from '../../config'
import { resolveFileUrl, handleImageFallback, getDownloadUrl, isPdfUrl } from '../../utils/fileUrl'
import CustomerHeader from '../../components/shared/CustomerHeader'
import CustomerFilterPanel from '../../components/shared/CustomerFilterPanel'
import '../../pages/dashboard.css'
import '../employee/CustomerInfo.css'

const auth = () => ({ Authorization: `Bearer ${getTokenByRole('admin')}` })
const fmt  = n => Number(parseFloat(n) || 0).toLocaleString('en-IN')

function CustomerDetailModal({ customer: c, onClose, onUpdate }) {
  const [txns, setTxns]         = useState(null)
  const [txnLoad, setTxnLoad]   = useState(false)
  const [lightbox, setLightbox] = useState(null)
  const [tab, setTab]           = useState('details')
  const [editing, setEditing]   = useState(false)
  const [editingDetails, setEditingDetails] = useState(false)
  const [imgUrls, setImgUrls]   = useState({ aadhar_img_url: c.aadhar_img_url || '', pan_img_url: c.pan_img_url || '', card_front_img_url: c.card_front_img_url || '' })
  const [saving, setSaving]     = useState(false)
  const [saveMsg, setSaveMsg]   = useState('')
  const [customer, setCustomer] = useState(c)
  const [editForm, setEditForm] = useState({
    name: c.name || '',
    email: c.email || '',
    phone: c.phone || '',
    pan: c.pan || '',
    aadhar: c.aadhar || '',
    acc_number: c.acc_number || '',
    source: c.source || '',
    referral_name: c.referral_name || '',
    referral_phone: c.referral_phone || '',
  })
  const [editError, setEditError] = useState('')

  const handleCustomerUpdate = async () => {
    // Validation
    if (!editForm.name?.trim()) {
      setEditError('Name is required')
      return
    }
    if (!editForm.email?.trim()) {
      setEditError('Email is required')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editForm.email.trim())) {
      setEditError('Please enter a valid email address')
      return
    }
    if (!editForm.phone?.trim()) {
      setEditError('Phone is required')
      return
    }
    if (!/^\d{10}$/.test(editForm.phone.trim())) {
      setEditError('Phone must be exactly 10 digits')
      return
    }
    if (!editForm.pan?.trim()) {
      setEditError('PAN is required')
      return
    }
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(editForm.pan.trim().toUpperCase())) {
      setEditError('PAN must be in format ABCDE1234F')
      return
    }
    if (editForm.aadhar?.trim() && !/^\d{12}$/.test(editForm.aadhar.trim())) {
      setEditError('Aadhar must be exactly 12 digits')
      return
    }
    if (editForm.referral_phone?.trim() && !/^\d{10}$/.test(editForm.referral_phone.trim())) {
      setEditError('Referral phone must be exactly 10 digits')
      return
    }

    setSaving(true)
    setEditError('')
    try {
      await onUpdate(customer.id, {
        ...editForm,
        pan: editForm.pan.trim().toUpperCase(),
        phone: editForm.phone.trim(),
        aadhar: editForm.aadhar?.trim() || null,
        source: editForm.source?.trim() || null,
        referral_phone: editForm.referral_phone?.trim() || null,
      })
      setCustomer(prev => ({ ...prev, ...editForm }))
      setEditingDetails(false)
      setSaveMsg('Customer details updated successfully!')
      setTimeout(() => setSaveMsg(''), 3000) // Clear message after 3 seconds
    } catch (err) {
      setEditError(err.message || 'Failed to update customer')
    } finally {
      setSaving(false)
    }
  }

  const handleEditChange = (field, value) => {
    setEditForm(prev => ({ ...prev, [field]: value }))
    if (editError) setEditError('')
  }

  const saveImages = async () => {
    setSaving(true); setSaveMsg('')
    try {
      const data = await api(`/customers/${customer.id}/images`, {
        method: 'PATCH', headers: { ...auth(), 'Content-Type': 'application/json' },
        body: JSON.stringify(imgUrls),
      })
      setCustomer(prev => ({ ...prev, ...data.customer }))
      setSaveMsg('Images updated successfully!')
      setEditing(false)
    } catch (e) { setSaveMsg('Error: ' + e.message) }
    setSaving(false)
  }

  const loadTxns = async () => {
    if (txns) return
    setTxnLoad(true)
    try {
      const data = await api(`/master/transactions?customer_id=${customer.id}`, { headers: auth() })
      setTxns(Array.isArray(data) ? data : [])
    } catch { setTxns([]) }
    setTxnLoad(false)
  }

  const handleTab = t => { setTab(t); if (t === 'transactions') loadTxns() }

  const statusColor = s => s === 'approved' ? '#059669' : s === 'rejected' ? '#dc2626' : '#d97706'
  const statusBg    = s => s === 'approved' ? '#d1fae5' : s === 'rejected' ? '#fee2e2' : '#fef3c7'

  const fields = [
    { label: 'Customer ID',   value: `#${customer.id}` },
    { label: 'Full Name',     value: customer.name || '—' },
    { label: 'Email',         value: customer.email || '—' },
    { label: 'Phone',         value: customer.phone || '—' },
    { label: 'Coins',         value: `🪙 ${customer.coins ?? 0}`, color: '#d4af37' },
    { label: 'PAN Number',    value: customer.pan || '—',    mono: true },
    { label: 'Aadhar Number', value: customer.aadhar ? customer.aadhar.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3') : '—', mono: true },
    { label: 'Account No.',   value: customer.acc_number || '—', mono: true },
    { label: 'Branch',        value: customer.branch || '—' },
    { label: 'Source',        value: customer.source || '—' },
    { label: 'Added By',      value: customer.added_by_name || '—' },
    { label: 'Reviewed By',   value: customer.reviewed_by_name || '—' },
    { label: 'Reviewed At',   value: customer.reviewed_at ? new Date(customer.reviewed_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—' },
    { label: 'Member Since',  value: new Date(customer.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) },
    ...(customer.referral_name || customer.referral_phone ? [
      { label: 'Referred By (Name)',   value: customer.referral_name  || '—' },
      { label: 'Referred By (Phone)',  value: customer.referral_phone || '—' },
    ] : []),
  ]

  const docs = [
    { key: 'aadhar_img_url',     label: '🪪 Aadhaar Card' },
    { key: 'pan_img_url',        label: '🆔 PAN Card' },
    { key: 'card_front_img_url', label: '🏧 Card Front' },
  ]

  return (
    <div onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: '#fff', borderRadius: 20, width: '100%', maxWidth: 640, maxHeight: '92vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: '0 32px 80px rgba(0,0,0,0.3)' }}>

        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg,#1a0a2e,#402070,#c02040)', padding: '20px 24px', flexShrink: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              <CustomerHeader customer={customer} txns={[]} dark={true} style={{ marginBottom: 8 }} />
              <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 12 }}>{customer.email} · {customer.phone}</div>
            </div>
            <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: 32, height: 32, borderRadius: '50%', cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
          </div>

          {/* Tabs */}
          <div style={{ display: 'flex', gap: 6, marginTop: 16 }}>
            {[['details','👤 Details'], ['documents','🖼️ Documents'], ['transactions','📋 Transactions']].map(([key, label]) => (
              <button key={key} onClick={() => handleTab(key)}
                style={{ padding: '6px 14px', borderRadius: 20, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
                  background: tab === key ? '#fff' : 'rgba(255,255,255,0.15)',
                  color: tab === key ? '#402070' : 'rgba(255,255,255,0.8)' }}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div style={{ overflowY: 'auto', flex: 1, padding: 20 }}>

          {/* ── Details Tab ── */}
          {tab === 'details' && (
            <div>
              {/* Edit/Save Controls */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#402070' }}>
                  {editingDetails ? '✏️ Editing Customer Details' : '👤 Customer Information'}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {editingDetails ? (
                    <>
                      <button 
                        onClick={() => {
                          setEditingDetails(false)
                          setEditError('')
                          setEditForm({
                            name: customer.name || '',
                            email: customer.email || '',
                            phone: customer.phone || '',
                            pan: customer.pan || '',
                            aadhar: customer.aadhar || '',
                            acc_number: customer.acc_number || '',
                            source: customer.source || '',
                            referral_name: customer.referral_name || '',
                            referral_phone: customer.referral_phone || '',
                          })
                        }}
                        style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', color: '#6b7280', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                      >
                        Cancel
                      </button>
                      <button 
                        onClick={handleCustomerUpdate}
                        disabled={saving}
                        style={{ padding: '6px 12px', borderRadius: 6, border: 'none', background: saving ? '#9ca3af' : 'linear-gradient(135deg,#402070,#c02040)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: saving ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                      >
                        {saving ? 'Saving...' : '✓ Save Changes'}
                      </button>
                    </>
                  ) : (
                    <button 
                      onClick={() => setEditingDetails(true)}
                      style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid rgba(64,32,112,0.3)', background: '#fff', color: '#402070', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                    >
                      ✏️ Edit Details
                    </button>
                  )}
                </div>
              </div>

              {/* Error Message */}
              {editError && (
                <div style={{ background: '#fee2e2', color: '#dc2626', padding: '10px 14px', borderRadius: 8, marginBottom: 16, fontSize: 13, fontWeight: 600 }}>
                  {editError}
                </div>
              )}

              {/* Success Message */}
              {saveMsg && (
                <div style={{ background: '#d1fae5', color: '#059669', padding: '10px 14px', borderRadius: 8, marginBottom: 16, fontSize: 13, fontWeight: 600 }}>
                  {saveMsg}
                </div>
              )}
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {editingDetails ? (
                  // Edit Form
                  <>
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', border: '2px solid rgba(64,32,112,0.1)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Full Name *</div>
                      <input
                        type="text"
                        value={editForm.name}
                        onChange={e => handleEditChange('name', e.target.value)}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 700, color: '#1a0a2e', outline: 'none' }}
                      />
                    </div>
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', border: '2px solid rgba(64,32,112,0.1)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Email *</div>
                      <input
                        type="email"
                        value={editForm.email}
                        onChange={e => handleEditChange('email', e.target.value)}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 700, color: '#1a0a2e', outline: 'none' }}
                      />
                    </div>
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', border: '2px solid rgba(64,32,112,0.1)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Phone *</div>
                      <input
                        type="tel"
                        value={editForm.phone}
                        onChange={e => {
                          const value = e.target.value.replace(/\D/g, '')
                          if (value.length <= 10) handleEditChange('phone', value)
                        }}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 700, color: '#1a0a2e', outline: 'none' }}
                        maxLength={10}
                      />
                    </div>
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', border: '2px solid rgba(64,32,112,0.1)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>PAN *</div>
                      <input
                        type="text"
                        value={editForm.pan}
                        onChange={e => handleEditChange('pan', e.target.value.toUpperCase())}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 700, color: '#1a0a2e', outline: 'none', textTransform: 'uppercase', fontFamily: 'monospace' }}
                        maxLength={10}
                      />
                    </div>
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', border: '2px solid rgba(64,32,112,0.1)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Aadhar</div>
                      <input
                        type="text"
                        value={editForm.aadhar}
                        onChange={e => {
                          const value = e.target.value.replace(/\D/g, '')
                          if (value.length <= 12) handleEditChange('aadhar', value)
                        }}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 700, color: '#1a0a2e', outline: 'none', fontFamily: 'monospace' }}
                        maxLength={12}
                      />
                    </div>
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', border: '2px solid rgba(64,32,112,0.1)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Account Number</div>
                      <input
                        type="text"
                        value={editForm.acc_number}
                        onChange={e => handleEditChange('acc_number', e.target.value)}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 700, color: '#1a0a2e', outline: 'none', fontFamily: 'monospace' }}
                      />
                    </div>
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', border: '2px solid rgba(64,32,112,0.1)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Source</div>
                      <select
                        value={editForm.source}
                        onChange={e => handleEditChange('source', e.target.value)}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 700, color: '#1a0a2e', outline: 'none' }}
                      >
                        <option value="">Select Source</option>
                        <option value="Insta Ad">Insta Ad</option>
                        <option value="Google search">Google search</option>
                        <option value="Referal">Referal</option>
                        <option value="Facebook">Facebook</option>
                        <option value="Website">Website</option>
                        <option value="Walk-in">Walk-in</option>
                        <option value="Local advertisement">Local advertisement</option>
                        <option value="Others">Others</option>
                      </select>
                    </div>
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', border: '2px solid rgba(64,32,112,0.1)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Referral Name</div>
                      <input
                        type="text"
                        value={editForm.referral_name}
                        onChange={e => handleEditChange('referral_name', e.target.value)}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 700, color: '#1a0a2e', outline: 'none' }}
                      />
                    </div>
                    <div style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px', border: '2px solid rgba(64,32,112,0.1)' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>Referral Phone</div>
                      <input
                        type="tel"
                        value={editForm.referral_phone}
                        onChange={e => {
                          const value = e.target.value.replace(/\D/g, '')
                          if (value.length <= 10) handleEditChange('referral_phone', value)
                        }}
                        style={{ width: '100%', border: 'none', background: 'transparent', fontSize: 13, fontWeight: 700, color: '#1a0a2e', outline: 'none' }}
                        maxLength={10}
                      />
                    </div>
                  </>
                ) : (
                  // Display Mode
                  fields.map(f => (
                    <div key={f.label} style={{ background: '#f8fafc', borderRadius: 10, padding: '10px 14px' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>{f.label}</div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#1a0a2e', fontFamily: f.mono ? 'monospace' : 'inherit', wordBreak: 'break-all' }}>{f.value}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ── Documents Tab ── */}
          {tab === 'documents' && (
            <div>
              {saveMsg && (
                <div style={{ marginBottom: 12, padding: '8px 14px', borderRadius: 8, background: saveMsg.startsWith('Error') ? '#fee2e2' : '#d1fae5', color: saveMsg.startsWith('Error') ? '#dc2626' : '#059669', fontSize: 13, fontWeight: 600 }}>
                  {saveMsg}
                </div>
              )}

              {/* Edit / Save toolbar */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14, gap: 8 }}>
                {editing ? (
                  <>
                    <button onClick={() => { setEditing(false); setSaveMsg(''); setImgUrls({ aadhar_img_url: customer.aadhar_img_url || '', pan_img_url: customer.pan_img_url || '', card_front_img_url: customer.card_front_img_url || '' }) }}
                      style={{ padding: '6px 16px', borderRadius: 8, border: '1.5px solid #e2e8f0', background: '#f8fafc', color: '#64748b', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                      Cancel
                    </button>
                    <button onClick={saveImages} disabled={saving}
                      style={{ padding: '6px 16px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg,#402070,#c02040)', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                      {saving ? 'Saving...' : '✓ Save Images'}
                    </button>
                  </>
                ) : (
                  <button onClick={() => { setEditing(true); setSaveMsg('') }}
                    style={{ padding: '6px 16px', borderRadius: 8, border: '1.5px solid rgba(64,32,112,0.3)', background: '#fff', color: '#402070', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                    ✏️ Edit Images
                  </button>
                )}
              </div>

              {/* Document cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 16 }}>
                {docs.map(d => {
                  const rawUrl = editing ? imgUrls[d.key] : customer[d.key]
                  const url = resolveFileUrl(rawUrl)
                  return (
                    <div key={d.key} style={{ background: '#f8fafc', borderRadius: 12, overflow: 'hidden', border: `1.5px solid ${editing ? 'rgba(64,32,112,0.3)' : '#e2e8f0'}` }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: '#402070', padding: '8px 12px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>{d.label}</span>
                        {url && !editing && (
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <a href={getDownloadUrl(rawUrl)} download title="Download" style={{ fontSize: 11, color: '#402070', textDecoration: 'none', fontWeight: 700 }}>⬇</a>
                            <a href={url} target="_blank" rel="noopener noreferrer" title="Open in new tab" style={{ fontSize: 10, color: '#402070', textDecoration: 'none' }}>🔗</a>
                          </div>
                        )}
                      </div>
                      {url ? (
                        isPdfUrl(url) ? (
                          <div onClick={() => !editing && setLightbox({ url, label: `${customer.name} — ${d.label}` })}
                            style={{ height: 140, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#402070', fontSize: 12, flexDirection: 'column', gap: 6, cursor: editing ? 'default' : 'pointer' }}>
                            <span style={{ fontSize: 32 }}>📄</span>
                            <span style={{ fontWeight: 700 }}>View PDF</span>
                          </div>
                        ) : (
                          <img src={url} alt={d.label}
                            onClick={() => !editing && setLightbox({ url, label: `${customer.name} — ${d.label}` })}
                            style={{ width: '100%', height: 140, objectFit: 'cover', cursor: editing ? 'default' : 'pointer', display: 'block' }}
                            onError={e => {
                              handleImageFallback(e, rawUrl, img => {
                                img.style.display = 'none'
                                const fb = img.nextElementSibling
                                if (fb) fb.style.display = 'flex'
                              })
                            }} />
                        )
                      ) : (
                        <div style={{ height: 140, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 12, flexDirection: 'column', gap: 6 }}>
                          <span style={{ fontSize: 28 }}>{d.label.split(' ')[0]}</span>
                          <span>Not uploaded</span>
                        </div>
                      )}
                      {url && !isPdfUrl(url) && (
                        <div style={{ height: 140, display: 'none', alignItems: 'center', justifyContent: 'center', color: '#dc2626', fontSize: 11, flexDirection: 'column', gap: 6, padding: 8, textAlign: 'center' }}>
                          <span>⚠️ Preview unavailable</span>
                          <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: '#402070', fontWeight: 700 }}>Open file ↗</a>
                        </div>
                      )}
                      {editing && (
                        <div style={{ padding: '8px 10px', borderTop: '1px solid #e2e8f0' }}>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            onChange={async (e) => {
                              const file = e.target.files[0]
                              if (!file) return
                              e.target.disabled = true
                              const label = e.target.nextSibling
                              if (label) label.style.display = 'inline'
                              const fd = new FormData()
                              fd.append(d.key.replace('_url', ''), file)
                              try {
                                const res = await fetch(`${config.API_URL}/customers/upload-kyc`, {
                                  method: 'POST',
                                  headers: { Authorization: `Bearer ${getTokenByRole('admin')}` },
                                  body: fd,
                                })
                                const data = await res.json()
                                if (!res.ok) throw new Error(data.error || 'Upload failed')
                                setImgUrls(prev => ({ ...prev, [d.key]: data[d.key] }))
                              } catch (err) { alert(err.message) }
                              finally { e.target.disabled = false; if (label) label.style.display = 'none' }
                            }}
                            style={{ width: '100%', fontSize: 11, boxSizing: 'border-box' }}
                          />
                          <span style={{ display: 'none', fontSize: 11, color: '#402070', fontWeight: 700 }}>⏳ Uploading...</span>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* ── Transactions Tab ── */}
          {tab === 'transactions' && (
            <div>
              {txnLoad ? <div className="dash-loading">Loading...</div> : txns === null ? (
                <div className="dash-empty">Loading transactions...</div>
              ) : txns.length === 0 ? (
                <div className="dash-empty">No transactions found for this customer</div>
              ) : (
                <>
                  {/* Summary */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                    {[
                      { label: 'Total Txns',   value: txns.length,                                                    color: '#402070' },
                      { label: 'Total Amount', value: `₹${fmt(txns.reduce((s,t) => s + parseFloat(t.amount||0), 0))}`, color: '#059669' },
                      { label: 'Total Charges',value: `₹${fmt(txns.reduce((s,t) => s + parseFloat(t.charges_amount||0), 0))}`, color: '#d97706' },
                    ].map(s => (
                      <div key={s.label} style={{ background: '#f8fafc', borderRadius: 10, padding: '12px 14px', textAlign: 'center' }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 4 }}>{s.label}</div>
                        <div style={{ fontSize: 18, fontWeight: 900, color: s.color }}>{s.value}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="dash-table">
                      <thead>
                        <tr><th>#</th><th>Date</th><th>Service</th><th>Platform</th><th>Amount</th><th>Charges</th><th>Settled</th></tr>
                      </thead>
                      <tbody>
                        {txns.map(t => (
                          <tr key={t.id}>
                            <td style={{ fontFamily: 'monospace', color: '#402070', fontWeight: 700, fontSize: 11 }}>#{t.id}</td>
                            <td style={{ fontSize: 11 }}>
                              <div>{new Date(t.created_at).toLocaleDateString('en-IN')}</div>
                              <div style={{ color: '#9ca3af' }}>{new Date(t.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div>
                            </td>
                            <td style={{ fontSize: 12 }}>{t.service_type || '—'}</td>
                            <td><span style={{ background: '#ede9fe', color: '#402070', padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>{t.platform || t.bill_platform || '—'}</span></td>
                            <td style={{ color: '#059669', fontWeight: 700 }}>₹{fmt(t.amount)}</td>
                            <td style={{ color: '#d97706', fontSize: 12 }}>₹{fmt(t.charges_amount || 0)}</td>
                            <td style={{ color: '#402070', fontWeight: 700 }}>₹{fmt(t.settled_amount || 0)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '14px 20px', borderTop: '1px solid #f1f5f9', display: 'flex', gap: 10, justifyContent: 'space-between', flexShrink: 0 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <a href={`tel:${customer.phone}`} style={{ padding: '8px 16px', borderRadius: 10, background: '#d1fae5', color: '#059669', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>📞 Call</a>
            <a href={`https://wa.me/${customer.phone?.replace(/\D/g,'')}?text=${encodeURIComponent(`Hi ${customer.name}, this is MoneySpot. How can we help you?`)}`}
              target="_blank" rel="noopener noreferrer"
              style={{ padding: '8px 16px', borderRadius: 10, background: '#25D366', color: '#fff', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>💬 WhatsApp</a>
          </div>
          <button onClick={onClose} style={{ padding: '8px 24px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#402070,#c02040)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>Close</button>
        </div>
      </div>

      {/* Lightbox */}
      {lightbox && (() => {
        const docUrl = resolveFileUrl(lightbox.url)
        return (
          <div onClick={() => setLightbox(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, overflow: 'hidden', maxWidth: 700, width: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: '#1a0a2e' }}>
                <span style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{lightbox.label}</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <a href={docUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#fff', fontSize: 12, textDecoration: 'underline', fontWeight: 600 }}>Open ↗</a>
                  <a href={getDownloadUrl(lightbox.url)} download style={{ color: '#fff', fontSize: 12, textDecoration: 'none', fontWeight: 700, background: 'rgba(255,255,255,0.18)', padding: '3px 10px', borderRadius: 6 }}>⬇ Download</a>
                  <button onClick={() => setLightbox(null)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: 28, height: 28, borderRadius: '50%', cursor: 'pointer' }}>✕</button>
                </div>
              </div>
              {isPdfUrl(docUrl) ? (
                <iframe src={docUrl} title={lightbox.label} style={{ width: '100%', height: '70vh', border: 'none' }} />
              ) : (
                <img
                  src={docUrl}
                  alt={lightbox.label}
                  onError={e => handleImageFallback(e, lightbox.url)}
                  style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain', display: 'block' }}
                />
              )}
            </div>
          </div>
        )
      })()}
    </div>
  )
}

const ADMIN_PAGE_SIZE = 50

export default function AdminCustomers() {
  const { all, allLoading: loading, reviewingId, error, msg, approve, reject, updateCustomer } = useCustomerRequests()
  const [search,     setSearch]     = useState('')
  const [selected,   setSelected]   = useState(null)
  const [lightbox,   setLightbox]   = useState(null)
  const [panelFilteredCustomers, setPanelFilteredCustomers] = useState([])
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return panelFilteredCustomers.filter(c =>
      !q || c.name?.toLowerCase().includes(q) || c.phone?.includes(q) || c.pan?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q)
    )
  }, [panelFilteredCustomers, search])

  useEffect(() => { setPage(1) }, [search, panelFilteredCustomers])

  const totalPages = Math.max(1, Math.ceil(filtered.length / ADMIN_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedCustomers = useMemo(
    () => filtered.slice((safePage - 1) * ADMIN_PAGE_SIZE, safePage * ADMIN_PAGE_SIZE),
    [filtered, safePage]
  )

  const counts = {
    total:    all.length,
    approved: all.filter(c => c.status === 'approved').length,
    pending:  all.filter(c => c.status === 'pending').length,
    rejected: all.filter(c => c.status === 'rejected').length,
  }

  return (
    <div className="dash-page">
      <AdminSidebar />
      <div className="dash-content">
        <div className="dash-topbar">
          <h1>👥 Customer Details</h1>
          <div className="dash-topbar-right">
            <input placeholder="Search name / phone / PAN / email..." value={search} onChange={e => setSearch(e.target.value)}
              style={{ padding: '7px 14px', borderRadius: 8, border: '1.5px solid rgba(64,32,112,0.2)', fontFamily: 'inherit', fontSize: 13, width: 260 }} />
          </div>
        </div>

        <div style={{ padding: '0 20px', marginTop: 10 }}>
          <CustomerFilterPanel customers={all} onFilterChange={setPanelFilteredCustomers} />
        </div>

        <div className="dash-main">
          {msg   && <div className="dash-alert dash-alert-success">✅ {msg}</div>}
          {error && <div className="dash-alert dash-alert-error">❌ {error}</div>}

          {/* Stats */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 20 }}>
            {[
              { label: 'Total',    value: counts.total,    color: '#402070', bg: '#ede9fe', icon: '👥' },
              { label: 'Approved', value: counts.approved, color: '#059669', bg: '#d1fae5', icon: '✅' },
              { label: 'Pending',  value: counts.pending,  color: '#d97706', bg: '#fef3c7', icon: '⏳' },
              { label: 'Rejected', value: counts.rejected, color: '#dc2626', bg: '#fee2e2', icon: '❌' },
            ].map(s => (
              <div key={s.label} style={{ background: '#fff', borderRadius: 14, padding: '16px 18px', boxShadow: '0 2px 12px rgba(64,32,112,0.08)', borderLeft: `4px solid ${s.color}`, display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, background: s.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>{s.icon}</div>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 }}>{s.label}</div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: s.color, lineHeight: 1.1 }}>{s.value}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Table */}
          <div className="dash-card">
            <div className="dash-card-header">
              <h2>All Customers ({filtered.length})</h2>
              <span style={{ fontSize: 12, color: '#9ca3af' }}>Click any row to view full details</span>
            </div>
            <div className="dash-table-wrap">
              {loading ? <div className="dash-loading">Loading...</div> : (
                <table className="dash-table">
                  <thead>
                    <tr><th>#</th><th>Name</th><th>Phone</th><th>PAN</th><th>Aadhar</th><th>Branch</th><th>Source</th><th>Coins</th><th>Documents</th><th>Status</th><th>Added By</th><th>Actions</th></tr>
                  </thead>
                  <tbody>
                    {pagedCustomers.map(c => (
                      <tr key={c.id} onClick={() => setSelected(c)} style={{ cursor: 'pointer' }}
                        onMouseEnter={e => e.currentTarget.style.background = '#f0f2f8'}
                        onMouseLeave={e => e.currentTarget.style.background = ''}>
                        <td style={{ fontFamily: 'monospace', color: '#402070', fontWeight: 700, fontSize: 11 }}>#{c.id}</td>
                        <td>
                          <strong>{c.name}</strong>
                          <div style={{ fontSize: 11, color: '#9ca3af' }}>{c.email}</div>
                        </td>
                        <td style={{ fontSize: 12 }}>{c.phone}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{c.pan}</td>
                        <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{c.aadhar ? c.aadhar.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3') : '—'}</td>
                        <td style={{ fontSize: 12 }}>{c.branch || '—'}</td>
                        <td style={{ fontSize: 12 }}>{c.source || '—'}</td>
                        <td style={{ fontWeight: 700, color: '#d4af37', fontSize: 13 }}>🪙 {c.coins ?? 0}</td>
                        <td onClick={e => e.stopPropagation()}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            {c.aadhar_img_url
                              ? isPdfUrl(c.aadhar_img_url)
                                ? <button className="req-doc-btn" onClick={() => setLightbox({ url: c.aadhar_img_url, label: `${c.name} — Aadhaar` })}>📄</button>
                                : <img src={resolveFileUrl(c.aadhar_img_url)} alt="Aadhar" loading="lazy" onClick={() => setLightbox({ url: c.aadhar_img_url, label: `${c.name} — Aadhaar` })}
                                    style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 4, cursor: 'pointer', border: '1.5px solid #e2e8f0' }} />
                              : <span style={{ fontSize: 10, color: '#9ca3af', background: '#f8fafc', padding: '2px 6px', borderRadius: 4 }}>No Aadhar</span>}
                            {c.pan_img_url
                              ? isPdfUrl(c.pan_img_url)
                                ? <button className="req-doc-btn" onClick={() => setLightbox({ url: c.pan_img_url, label: `${c.name} — PAN` })}>📄</button>
                                : <img src={resolveFileUrl(c.pan_img_url)} alt="PAN" loading="lazy" onClick={() => setLightbox({ url: c.pan_img_url, label: `${c.name} — PAN` })}
                                    style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 4, cursor: 'pointer', border: '1.5px solid #e2e8f0' }} />
                              : <span style={{ fontSize: 10, color: '#9ca3af', background: '#f8fafc', padding: '2px 6px', borderRadius: 4 }}>No PAN</span>}
                            {c.card_front_img_url
                              ? isPdfUrl(c.card_front_img_url)
                                ? <button className="req-doc-btn" onClick={() => setLightbox({ url: c.card_front_img_url, label: `${c.name} — Card` })}>📄</button>
                                : <img src={resolveFileUrl(c.card_front_img_url)} alt="Card" loading="lazy" onClick={() => setLightbox({ url: c.card_front_img_url, label: `${c.name} — Card` })}
                                    style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 4, cursor: 'pointer', border: '1.5px solid #e2e8f0' }} />
                              : <span style={{ fontSize: 10, color: '#9ca3af', background: '#f8fafc', padding: '2px 6px', borderRadius: 4 }}>No Card</span>}
                          </div>
                        </td>
                        <td>
                          <span style={{ background: c.status === 'approved' ? '#d1fae5' : c.status === 'rejected' ? '#fee2e2' : '#fef3c7', color: c.status === 'approved' ? '#059669' : c.status === 'rejected' ? '#dc2626' : '#d97706', padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700 }}>
                            {c.status === 'approved' ? '✅ Approved' : c.status === 'rejected' ? '❌ Rejected' : '⏳ Pending'}
                          </span>
                        </td>
                        <td style={{ fontSize: 12 }}>{c.added_by_name || '—'}</td>
                        <td onClick={e => e.stopPropagation()}>
                          {c.status === 'pending' ? (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button className="dash-btn dash-btn-success dash-btn-sm" disabled={reviewingId === c.id} onClick={() => approve(c.id)}>✅</button>
                              <button className="dash-btn dash-btn-danger  dash-btn-sm" disabled={reviewingId === c.id} onClick={() => reject(c.id)}>❌</button>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                              <button 
                                onClick={() => setSelected(c)}
                                style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', color: '#402070', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                              >
                                ✏️ Edit
                              </button>
                              <span style={{ fontSize: 11, color: '#9ca3af' }}>{c.reviewed_by_name || '—'}</span>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!filtered.length && <tr><td colSpan={12} className="dash-empty">No customers found</td></tr>}
                  </tbody>
                </table>
              )}
              {totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderTop: '1px solid #f1f5f9', fontSize: 12, color: '#64748b' }}>
                  <span>Showing {(safePage - 1) * ADMIN_PAGE_SIZE + 1}–{Math.min(safePage * ADMIN_PAGE_SIZE, filtered.length)} of {filtered.length}</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="dash-btn dash-btn-sm" disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>← Prev</button>
                    <span style={{ alignSelf: 'center', fontWeight: 700, color: '#402070' }}>Page {safePage} / {totalPages}</span>
                    <button className="dash-btn dash-btn-sm" disabled={safePage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Next →</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {selected && <CustomerDetailModal customer={selected} onClose={() => setSelected(null)} onUpdate={updateCustomer} />}

      {lightbox && (() => {
        const docUrl = resolveFileUrl(lightbox.url)
        return (
          <div onClick={() => setLightbox(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 16, overflow: 'hidden', maxWidth: 700, width: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', background: '#1a0a2e' }}>
                <span style={{ color: '#fff', fontWeight: 700 }}>{lightbox.label}</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <a href={docUrl} target="_blank" rel="noopener noreferrer" style={{ color: '#fff', fontSize: 12, textDecoration: 'underline', fontWeight: 600 }}>Open ↗</a>
                  <a href={getDownloadUrl(lightbox.url)} download style={{ color: '#fff', fontSize: 12, textDecoration: 'none', fontWeight: 700, background: 'rgba(255,255,255,0.18)', padding: '3px 10px', borderRadius: 6 }}>⬇ Download</a>
                  <button onClick={() => setLightbox(null)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: 28, height: 28, borderRadius: '50%', cursor: 'pointer' }}>✕</button>
                </div>
              </div>
              {isPdfUrl(docUrl) ? (
                <iframe src={docUrl} title={lightbox.label} style={{ width: '100%', height: '70vh', border: 'none' }} />
              ) : (
                <img
                  src={docUrl}
                  alt={lightbox.label}
                  onError={e => handleImageFallback(e, lightbox.url)}
                  style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain', display: 'block' }}
                />
              )}
            </div>
          </div>
        )
      })()}
    </div>
  )
}
