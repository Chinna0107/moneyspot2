import { useState, useEffect, useCallback } from 'react'
import { MdCheckCircle, MdCancel, MdClose, MdVisibility, MdFilterList, MdRefresh, MdWarning } from 'react-icons/md'
import AccountantSidebar from '../../components/accountant/AccountantSidebar'
import config from '../../config'
import { getCurrentToken, getUserByRole } from '../../utils/tokenUtils'
import { exportToExcel, exportToPDF } from '../../utils/exportUtils'
import './Accountant.css'

const REJECT_REASONS = [
  'Amount Mismatch',
  'Receipt / Proof Missing',
  'Duplicate Entry',
  'Wrong Branch',
  'Customer Details Incorrect',
]

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`

const STATUS_STYLE = {
  verified: { bg: '#dcfce7', color: '#166534' },
  missed:   { bg: '#fee2e2', color: '#991b1b' },
  pending:  { bg: '#fef3c7', color: '#92400e' },
}

export default function AccountantTransactions({ status = 'pending', title = 'Pending Verifications' }) {
  const [rows, setRows]           = useState([])
  const [txnIds, setTxnIds]       = useState({
    bill_pay_txn_id: '', withdrawal_txn_id: '', withdrawal_amount: '', collection_txn_id: '', charges_amount: '', payout_txn_id: '', payout_fee: '',
    bill_verified: false, withdrawal_verified: false, charges_verified: false, payout_verified: false
  })
  const [loading, setLoading]     = useState(true)
  const [branch, setBranch]       = useState('all')
  const [service, setService]     = useState('all')
  const [fromDate, setFromDate]   = useState('')
  const [toDate, setToDate]       = useState('')
  const [search, setSearch]       = useState('')
  const [msg, setMsg]             = useState('')
  const [selectedTx, setSelectedTx] = useState(null)
  const [note, setNote]           = useState('')
  const [modalError, setModalError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [att, setAtt] = useState(null)
  const [attLoading, setAttLoading] = useState(false)
  const [missedEntries, setMissedEntries] = useState([])
  const [wallets, setWallets] = useState([])
  const [showMissedModal, setShowMissedModal] = useState(false)
  const [missedSubmitting, setMissedSubmitting] = useState(false)
  const [missedForm, setMissedForm] = useState({
    branch: '', wallet_platform: '', discrepancy_type: 'unrecorded',
    moneyspot_txn_id: '', recorded_amount: '0', actual_wallet_amount: '',
    wallet_txn_id: '', txn_date: new Date().toISOString().split('T')[0], notes: ''
  })

  const checkAttendance = useCallback(async () => {
    if (status !== 'pending') return
    try {
      const r = await fetch(`${config.API_URL}/accountant/attendance/today`, {
        headers: { Authorization: `Bearer ${getCurrentToken()}` }
      })
      if (r.ok) setAtt(await r.json())
    } catch (_) {}
  }, [status])

  useEffect(() => { checkAttendance() }, [checkAttendance])

  const handleAttendanceAction = async (type) => {
    setAttLoading(true)
    try {
      const r = await fetch(`${config.API_URL}/accountant/attendance/mark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentToken()}` },
        body: JSON.stringify({ type })
      })
      if (r.ok) {
        await checkAttendance()
        fetchRows()
      }
    } finally {
      setAttLoading(false)
    }
  }
  const [attendance, setAttendance] = useState(null)

  const user     = getUserByRole('accountant')
  const branches = Array.isArray(user?.assigned_branches) ? user.assigned_branches : []

  // Fetch today's attendance to gate verification
  useEffect(() => {
    fetch(`${config.API_URL}/accountant/attendance/today`, {
      headers: { Authorization: `Bearer ${getCurrentToken()}` }
    })
      .then(r => r.ok ? r.json() : null)
      .then(d => setAttendance(d))
      .catch(() => {})
  }, [])

  const fetchRows = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ status })
      if (branch !== 'all') params.set('branch', branch)
      if (service !== 'all') params.set('service', service)
      if (fromDate) params.set('from', fromDate)
      if (toDate) params.set('to', toDate)
      if (search.trim()) params.set('search', search.trim())
      const res = await fetch(`${config.API_URL}/accountant/transactions?${params}`, {
        headers: { Authorization: `Bearer ${getCurrentToken()}` }
      })
      if (res.ok) setRows(await res.json())
      if (status === 'missed') {
        const [mRes, wRes] = await Promise.all([
          fetch(`${config.API_URL}/accountant/missed-entries`, { headers: { Authorization: `Bearer ${getCurrentToken()}` } }),
          fetch(`${config.API_URL}/accountant/wallets`, { headers: { Authorization: `Bearer ${getCurrentToken()}` } })
        ])
        if (mRes.ok) setMissedEntries(await mRes.json())
        if (wRes.ok) setWallets(await wRes.json())
      }
    } catch (_) {}
    finally { setLoading(false) }
  }, [status, branch, service, fromDate, toDate, search])

  useEffect(() => { fetchRows() }, [fetchRows])

  const openModal = (tx) => {
    setSelectedTx(tx)
    setNote(tx.verification_notes || '')
    const vd = tx.verification_details || {}
    setTxnIds({
      bill_pay_txn_id: vd.bill_pay_txn_id || '',
      withdrawal_txn_id: vd.withdrawal_txn_id || '',
      withdrawal_amount: vd.withdrawal_amount || '',
      collection_txn_id: vd.collection_txn_id || '',
      charges_amount: vd.charges_amount || '',
      payout_txn_id: vd.payout_txn_id || '',
      payout_fee: vd.payout_fee || '',
      bill_verified: !!vd.bill_verified,
      withdrawal_verified: !!vd.withdrawal_verified,
      charges_verified: !!vd.charges_verified,
      payout_verified: !!vd.payout_verified
    })
    setModalError('')
  }

  const handleVerify = async (newStatus) => {
    if (!attendance?.check_in) {
      setModalError('You must check in first before verifying transactions.')
      return
    }
    if (attendance?.check_out) {
      setModalError('You have already checked out. Verification is only allowed during active shift.')
      return
    }
    if (attendance?.lunch_start && !attendance?.lunch_end) {
      setModalError('You are on lunch break. Please resume work before verifying.')
      return
    }
    if (newStatus === 'missed' && !note.trim()) {
      setModalError('Please select or enter a reason for rejecting / marking as missed.')
      return
    }
    setSubmitting(true); setModalError('')
    try {
      const res = await fetch(`${config.API_URL}/accountant/transactions/${selectedTx.id}/verify`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentToken()}` },
        body: JSON.stringify({ status: newStatus, notes: note.trim(), verification_details: txnIds })
      })
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Failed') }
      setMsg(`✅ Transaction #${selectedTx.id} marked as ${newStatus === 'verified' ? 'Verified' : 'Missed / Rejected'}`)
      setSelectedTx(null)
      fetchRows()
      setTimeout(() => setMsg(''), 4000)
    } catch (err) { setModalError(err.message) }
    finally { setSubmitting(false) }
  }

  // Derived stats
  const total    = rows.length
  const verified = rows.filter(r => r.verification_status === 'verified').length
  const missed   = rows.filter(r => r.verification_status === 'missed').length
  const pending  = rows.filter(r => !r.verification_status || r.verification_status === 'pending').length
  const totalAmt = rows.reduce((s, r) => s + Number(r.amount || 0), 0)

  const isCheckedIn   = !!attendance?.check_in
  const isCheckedOut  = !!attendance?.check_out
  const isOnLunch     = !!attendance?.lunch_start && !attendance?.lunch_end
  const canVerify     = isCheckedIn && !isCheckedOut && !isOnLunch

  const attBanner = !isCheckedIn
    ? { bg: '#fef3c7', color: '#92400e', icon: '⚠️', text: 'You must check in before you can verify transactions.' }
    : isOnLunch
    ? { bg: '#fff7ed', color: '#c2410c', icon: '🍽️', text: 'You are on lunch break. Resume work to verify transactions.' }
    : isCheckedOut
    ? { bg: '#fee2e2', color: '#991b1b', icon: '🔒', text: 'You have checked out. Verification is closed for today.' }
    : null

  return (
    <div className="acc-shell">
      <AccountantSidebar />
      <main className="sa-main acc-main">

        {/* Header */}
        <div className="acc-header">
          <div>
            <h1 className="acc-title">{title}</h1>
            <p className="acc-subtitle">Click any row to inspect full details and verify or reject</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={fetchRows} style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1',
              background: '#fff', color: '#334155', fontWeight: 600, cursor: 'pointer', fontSize: 13
            }}><MdRefresh size={15} /> Refresh</button>
            {status === 'missed' && (
              <button type="button" onClick={() => {
                setMissedForm(f => ({ ...f, branch: branches[0] || '' }))
                setShowMissedModal(true)
              }} className="acc-btn-primary" style={{ fontSize: 13, padding: '8px 14px' }}>
                + Report Wallet Discrepancy
              </button>
            )}
            <button type="button" onClick={() => exportToExcel(
              `accountant-${status}-transactions`,
              ['ID', 'Date', 'Time', 'Branch', 'Customer', 'Service', 'Amount', 'Employee', 'Status'],
              rows.map(tx => [
                tx.id,
                new Date(tx.created_at).toLocaleDateString('en-IN'),
                new Date(tx.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
                tx.branch, tx.customer_name, tx.service_type, tx.amount, tx.employee_name || '-', tx.verification_status || 'pending'
              ])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #16a34a', background: '#f0fdf4', color: '#166534', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              ⬇ Excel
            </button>
            <button type="button" onClick={() => exportToPDF(
              title,
              ['ID', 'Date', 'Branch', 'Customer', 'Service', 'Amount', 'Employee', 'Status'],
              rows.map(tx => [`#${tx.id}`, new Date(tx.created_at).toLocaleDateString('en-IN'), tx.branch, tx.customer_name, tx.service_type, fmt(tx.amount), tx.employee_name || '-', tx.verification_status || 'pending'])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #dc2626', background: '#fef2f2', color: '#991b1b', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              ⬇ PDF
            </button>
          </div>
        </div>

        {/* Attendance gate banner */}
        {attBanner && (
          <div style={{
            background: attBanner.bg, color: attBanner.color,
            border: `1px solid ${attBanner.color}40`,
            borderRadius: 12, padding: '12px 18px', marginBottom: 18,
            display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, fontSize: 14
          }}>
            <MdWarning size={20} /> {attBanner.icon} {attBanner.text}
          </div>
        )}

        {/* Stats bar */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 14, marginBottom: 22 }}>
          {[
            { label: 'Total', value: total,    color: '#2563eb', bg: '#eff6ff' },
            { label: 'Pending',  value: pending,  color: '#d97706', bg: '#fffbeb' },
            { label: 'Verified', value: verified, color: '#16a34a', bg: '#f0fdf4' },
            { label: 'Missed',   value: missed,   color: '#dc2626', bg: '#fef2f2' },
            { label: 'Total Value', value: fmt(totalAmt), color: '#7c3aed', bg: '#f5f3ff', wide: true },
          ].map(s => (
            <div key={s.label} className="acc-stat-card" style={{ background: s.bg, border: `1px solid ${s.color}25`, borderTop: `3px solid ${s.color}` }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: s.color, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6 }}>{s.label}</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18, alignItems: 'center' }}>
          <MdFilterList size={18} color="#64748b" />
          <select value={branch} onChange={e => setBranch(e.target.value)}
            style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 500, fontSize: 13 }}>
            <option value="all">All Branches</option>
            {branches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
          <select value={service} onChange={e => setService(e.target.value)}
            style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 500, fontSize: 13 }}>
            <option value="all">All Services</option>
            {Array.from(new Set(rows.map(r => r.service_type).filter(Boolean))).map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}
            style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13 }} />
          <span style={{ fontSize: 12, color: '#64748b' }}>→</span>
          <input type="date" value={toDate} onChange={e => setToDate(e.target.value)}
            style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13 }} />
          <input type="text" placeholder="Search customer, service, ID..." value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', minWidth: 220, fontSize: 13 }} />
          {(branch !== 'all' || service !== 'all' || fromDate || toDate || search) && (
            <button type="button" onClick={() => { setBranch('all'); setService('all'); setFromDate(''); setToDate(''); setSearch('') }}
              style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#f8fafc', color: '#475569', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Clear
            </button>
          )}
        </div>

        {msg && (
          <div style={{ background: '#dcfce7', color: '#166534', padding: '10px 16px', borderRadius: 10, marginBottom: 16, fontWeight: 600, fontSize: 14 }}>
            {msg}
          </div>
        )}

        {/* Table */}
        {status === 'pending' && att !== null && !att?.check_in ? (
          <div className="acc-card" style={{ padding: 48, textAlign: 'center', maxWidth: 520, margin: '40px auto' }}>
            <div style={{ fontSize: 40, marginBottom: 10 }}>🔒</div>
            <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800 }}>Check-In Required</h2>
            <p style={{ margin: '0 0 20px', color: '#64748b', fontSize: 14 }}>
              Please mark your attendance Check-In for today before viewing or verifying pending transactions.
            </p>
            <button type="button" disabled={attLoading} onClick={() => handleAttendanceAction('check_in')} className="acc-btn-primary" style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              opacity: attLoading ? 0.65 : 1, cursor: attLoading ? 'not-allowed' : 'pointer'
            }}>
              {attLoading ? 'Checking In...' : 'Check In Now'}
            </button>
          </div>
        ) : status === 'pending' && att?.lunch_start && !att?.lunch_end ? (
          <div className="acc-card" style={{ padding: 48, textAlign: 'center', maxWidth: 520, margin: '40px auto' }}>
            <div style={{ fontSize: 40, marginBottom: 10 }}>🍽️</div>
            <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800 }}>On Lunch Break</h2>
            <p style={{ margin: '0 0 20px', color: '#64748b', fontSize: 14 }}>
              You started lunch at {att.lunch_start}. Please resume work to continue verifying pending transactions.
            </p>
            <button type="button" disabled={attLoading} onClick={() => handleAttendanceAction('lunch_end')} className="acc-btn-primary" style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              background: 'linear-gradient(135deg, #10b981, #059669)',
              opacity: attLoading ? 0.65 : 1, cursor: attLoading ? 'not-allowed' : 'pointer'
            }}>
              {attLoading ? 'Resuming...' : 'Resume Work'}
            </button>
          </div>
        ) : (
        <div className="acc-card">
          <table className="acc-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Date & Time</th>
                <th>Branch</th>
                <th>Customer</th>
                <th>Service</th>
                <th>Amount</th>
                <th>Employee</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1,2,3,4,5].map(i => (
                  <tr key={i}><td colSpan={9} style={{ padding: '10px 14px' }}><div className="acc-skeleton acc-skeleton-row" /></td></tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
                    <div style={{ fontSize: 32, marginBottom: 8 }}>✅</div>
                    <div style={{ fontWeight: 600 }}>No transactions found.</div>
                  </td>
                </tr>
              ) : rows.map(tx => {
                const st = tx.verification_status || 'pending'
                const stStyle = STATUS_STYLE[st] || STATUS_STYLE.pending
                return (
                  <tr key={tx.id} onClick={() => openModal(tx)} style={{ cursor: 'pointer' }}>
                    <td style={{ fontWeight: 700, color: '#2563eb' }}>#{tx.id}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{new Date(tx.created_at).toLocaleDateString('en-IN')}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        {new Date(tx.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}
                      </div>
                    </td>
                    <td>
                      <span style={{ background: '#eff6ff', color: '#1d4ed8', padding: '3px 10px', borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
                        {tx.branch}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{tx.customer_name || tx.cust_name || '—'}</td>
                    <td style={{ fontSize: 13, color: '#475569' }}>{tx.service_type}</td>
                    <td style={{ fontWeight: 800, color: '#0f172a' }}>{fmt(tx.amount)}</td>
                    <td style={{ fontSize: 13 }}>{tx.employee_name || '—'}</td>
                    <td>
                      <span style={{
                        padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
                        background: stStyle.bg, color: stStyle.color
                      }}>{st}</span>
                    </td>
                    <td>
                      <button type="button" onClick={e => { e.stopPropagation(); openModal(tx) }}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px',
                          borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff',
                          cursor: 'pointer', fontSize: 12, fontWeight: 600, color: '#1e293b'
                        }}>
                        <MdVisibility size={14} /> Inspect
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        )}

        {/* Detail Modal */}
        {status === 'missed' && (
          <div className="acc-card" style={{ marginTop: 24 }}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Reported Wallet Discrepancies (Unrecorded / Amount Mismatch)</h3>
              <button type="button" onClick={() => exportToExcel(
                'wallet-discrepancies',
                ['Date', 'Branch', 'Type', 'Wallet', 'MoneySpot Amt', 'Actual Wallet Amt', 'Difference', 'Wallet Txn ID', 'Notes'],
                missedEntries.map(m => [String(m.txn_date || m.created_at).slice(0, 10), m.branch, m.discrepancy_type, m.wallet_platform, m.recorded_amount, m.actual_wallet_amount, m.difference_amount, m.wallet_txn_id || '-', m.notes || '-'])
              )} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #16a34a', background: '#f0fdf4', color: '#166534', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>
                Export Excel
              </button>
            </div>
            <table className="acc-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Branch</th>
                  <th>Type</th>
                  <th>Wallet / Platform</th>
                  <th>MoneySpot Amt</th>
                  <th>Actual Wallet Amt</th>
                  <th>Difference</th>
                  <th>Wallet Txn ID</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {missedEntries.length === 0 ? (
                  <tr><td colSpan={9} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No wallet discrepancies reported yet.</td></tr>
                ) : missedEntries.map(m => (
                  <tr key={m.id}>
                    <td>{String(m.txn_date || m.created_at).slice(0, 10)}</td>
                    <td style={{ fontWeight: 600 }}>{m.branch}</td>
                    <td>
                      <span style={{
                        padding: '3px 10px', borderRadius: 12, fontSize: 11, fontWeight: 700,
                        background: m.discrepancy_type === 'unrecorded' ? '#fef3c7' : '#fee2e2',
                        color: m.discrepancy_type === 'unrecorded' ? '#92400e' : '#991b1b'
                      }}>
                        {m.discrepancy_type === 'unrecorded' ? 'Unrecorded' : 'Amount Mismatch'}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{m.wallet_platform}</td>
                    <td>{fmt(m.recorded_amount)}</td>
                    <td style={{ fontWeight: 700 }}>{fmt(m.actual_wallet_amount)}</td>
                    <td style={{ fontWeight: 800, color: Number(m.difference_amount) !== 0 ? '#dc2626' : '#16a34a' }}>
                      {fmt(m.difference_amount)}
                    </td>
                    <td>{m.wallet_txn_id || '—'}</td>
                    <td>{m.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {showMissedModal && (
          <div onClick={() => setShowMissedModal(false)} style={{
            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16
          }}>
            <div onClick={e => e.stopPropagation()} style={{
              background: '#fff', borderRadius: 18, padding: 24, width: '100%', maxWidth: 540,
              boxShadow: '0 25px 60px rgba(15, 23, 42, 0.25)', maxHeight: '90vh', overflowY: 'auto'
            }}>
              <h2 style={{ margin: '0 0 14px', fontSize: 19, fontWeight: 800 }}>Report Wallet Discrepancy</h2>
              <form onSubmit={async (e) => {
                e.preventDefault()
                setMissedSubmitting(true)
                try {
                  const r = await fetch(`${config.API_URL}/accountant/missed-entries`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentToken()}` },
                    body: JSON.stringify(missedForm)
                  })
                  if (r.ok) {
                    setMsg('Wallet discrepancy reported successfully')
                    setShowMissedModal(false)
                    fetchRows()
                  }
                } finally {
                  setMissedSubmitting(false)
                }
              }} style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Discrepancy Type *</label>
                    <select value={missedForm.discrepancy_type}
                      onChange={e => setMissedForm(f => ({ ...f, discrepancy_type: e.target.value, recorded_amount: e.target.value === 'unrecorded' ? '0' : f.recorded_amount }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}>
                      <option value="unrecorded">Unrecorded in MoneySpot</option>
                      <option value="amount_mismatch">Amount Mismatch</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Branch *</label>
                    <select required value={missedForm.branch} onChange={e => setMissedForm(f => ({ ...f, branch: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}>
                      <option value="">Select Branch</option>
                      {branches.map(b => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Wallet / Platform *</label>
                    <select required value={missedForm.wallet_platform}
                      onChange={e => setMissedForm(f => ({ ...f, wallet_platform: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}>
                      <option value="">Select Wallet / Platform</option>
                      {Array.from(new Set(wallets.map(w => w.name || w.wallet_name || w.platform).filter(Boolean))).map(w => (
                        <option key={w} value={w}>{w}</option>
                      ))}
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Transaction Date *</label>
                    <input type="date" required value={missedForm.txn_date}
                      onChange={e => setMissedForm(f => ({ ...f, txn_date: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Recorded in MoneySpot (₹)</label>
                    <input type="number" step="0.01" disabled={missedForm.discrepancy_type === 'unrecorded'}
                      value={missedForm.recorded_amount}
                      onChange={e => setMissedForm(f => ({ ...f, recorded_amount: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', background: missedForm.discrepancy_type === 'unrecorded' ? '#f1f5f9' : '#fff' }} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Actual Wallet Amount (₹) *</label>
                    <input type="number" step="0.01" required placeholder="e.g. 10000" value={missedForm.actual_wallet_amount}
                      onChange={e => setMissedForm(f => ({ ...f, actual_wallet_amount: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>Wallet Txn / UTR ID</label>
                    <input placeholder="Optional Txn ID" value={missedForm.wallet_txn_id}
                      onChange={e => setMissedForm(f => ({ ...f, wallet_txn_id: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                  </div>
                  {missedForm.discrepancy_type === 'amount_mismatch' && (
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>MoneySpot Txn ID</label>
                      <input type="number" placeholder="e.g. 46739" value={missedForm.moneyspot_txn_id}
                        onChange={e => setMissedForm(f => ({ ...f, moneyspot_txn_id: e.target.value }))}
                        style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Notes / Explanation</label>
                  <textarea rows={2} placeholder="Describe the unrecorded transaction or amount mismatch..." value={missedForm.notes}
                    onChange={e => setMissedForm(f => ({ ...f, notes: e.target.value }))}
                    style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <button type="button" onClick={() => setShowMissedModal(false)} style={{
                    padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer'
                  }}>Cancel</button>
                  <button type="submit" disabled={missedSubmitting} className="acc-btn-primary" style={{
                    opacity: missedSubmitting ? 0.65 : 1, cursor: missedSubmitting ? 'not-allowed' : 'pointer'
                  }}>{missedSubmitting ? 'Saving...' : 'Save Discrepancy'}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {selectedTx && (
          <div onClick={() => setSelectedTx(null)} style={{
            position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', backdropFilter: 'blur(6px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16
          }}>
            <div onClick={e => e.stopPropagation()} style={{
              background: '#fff', borderRadius: 22, width: '100%', maxWidth: 1020,
              boxShadow: '0 30px 70px rgba(15,23,42,0.3)', maxHeight: '92vh', overflowY: 'auto',
              display: 'flex', flexDirection: 'column'
            }}>
              {/* Modal header */}
              <div style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #312e81 100%)',
                padding: '22px 26px', borderRadius: '22px 22px 0 0',
                display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#fff' }}>
                      Transaction #{selectedTx.id}
                    </h2>
                    <span style={{
                      padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
                      background: STATUS_STYLE[selectedTx.verification_status || 'pending'].bg,
                      color: STATUS_STYLE[selectedTx.verification_status || 'pending'].color
                    }}>{selectedTx.verification_status || 'pending'}</span>
                  </div>
                  <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 5 }}>
                    {new Date(selectedTx.created_at).toLocaleString('en-IN')} · {selectedTx.branch} · By <strong style={{ color: '#cbd5e1' }}>{selectedTx.employee_name || '—'}</strong>
                  </div>
                </div>
                <button onClick={() => setSelectedTx(null)} style={{
                  background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 10,
                  padding: 8, cursor: 'pointer', color: '#fff', display: 'flex'
                }}><MdClose size={20} /></button>
              </div>

              <div style={{ padding: '22px 26px', flex: 1 }}>
                {/* Amount hero */}
                <div style={{
                  background: 'linear-gradient(135deg, #1e293b, #312e81)',
                  borderRadius: 14, padding: '16px 20px', marginBottom: 20,
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12
                }}>
                  <div>
                    <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{selectedTx.service_type}</div>
                    <div style={{ fontSize: 28, fontWeight: 900, color: '#fff', marginTop: 2 }}>{fmt(selectedTx.amount)}</div>
                    {selectedTx.profit > 0 && (
                      <div style={{ fontSize: 12, color: '#34d399', marginTop: 2 }}>Profit: {fmt(selectedTx.profit)}</div>
                    )}
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 11, color: '#94a3b8' }}>Customer</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#fff' }}>{selectedTx.customer_name || selectedTx.cust_name || '—'}</div>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>{selectedTx.cust_mobile || ''}</div>
                  </div>
                </div>

                {/* Attendance gate warning inside modal */}
                {!canVerify && (
                  <div style={{
                    background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 10,
                    padding: '10px 14px', marginBottom: 14, fontSize: 13, color: '#92400e', fontWeight: 700,
                    display: 'flex', alignItems: 'center', gap: 8
                  }}>
                    <MdWarning size={18} />
                    {!isCheckedIn ? 'Check in first to verify transactions.'
                      : isOnLunch ? 'Resume from lunch to verify transactions.'
                      : 'You have checked out — verification closed for today.'}
                  </div>
                )}

                {/* Rejection reasons */}
                <div style={{
                display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, marginBottom: 16
              }}>
                {/* Section 1: Bill Paid (only when Bill Pay is involved) */}
                {(selectedTx.service_type?.toLowerCase().includes('bill') || Number(selectedTx.bill_amount || 0) > 0) && (
                <div style={{
                  background: txnIds.bill_verified ? '#f0fdf4' : '#f8fafc',
                  border: txnIds.bill_verified ? '1.5px solid #16a34a' : '1px solid #e2e8f0',
                  borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12,
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)', transition: 'all 0.2s ease'
                }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>1. Bill Paid</div>
                    <div style={{ fontSize: 12, color: '#475569', display: 'grid', gap: 4 }}>
                      <div>Platform: <strong>{selectedTx.bill_platform || selectedTx.bill_payment_platform || '—'}</strong></div>
                      <div>Bill Amount: <strong>{fmt(selectedTx.bill_amount)}</strong></div>
                      <div>Bill Remaining: <strong>{fmt(selectedTx.bill_remaining)}</strong></div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <input type="text" placeholder="Bill Payment Txn ID"
                      disabled={txnIds.bill_verified}
                      value={txnIds.bill_pay_txn_id}
                      onChange={e => setTxnIds(p => ({ ...p, bill_pay_txn_id: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, background: txnIds.bill_verified ? '#e2e8f0' : '#fff' }} />
                    <button type="button" disabled={txnIds.bill_verified} onClick={() => setTxnIds(p => ({ ...p, bill_verified: true }))} style={{
                      padding: '7px 12px', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: 12,
                      cursor: txnIds.bill_verified ? 'not-allowed' : 'pointer',
                      background: txnIds.bill_verified ? '#16a34a' : '#e2e8f0',
                      color: txnIds.bill_verified ? '#fff' : '#334155'
                    }}>
                      {txnIds.bill_verified ? '🔒 Bill Paid Verified' : 'Verify Bill Paid'}
                    </button>
                  </div>
                </div>
                )}

                {/* Section 2: Amount Withdrawal */}
                <div style={{
                  background: txnIds.withdrawal_verified ? '#f0fdf4' : '#f8fafc',
                  border: txnIds.withdrawal_verified ? '1.5px solid #16a34a' : '1px solid #e2e8f0',
                  borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12,
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)', transition: 'all 0.2s ease'
                }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>2. Amount Withdrawal</div>
                    <div style={{ fontSize: 12, color: '#475569', display: 'grid', gap: 4 }}>
                      <div>Platform: <strong>{selectedTx.platform || selectedTx.withdrawal_platform || selectedTx.payment_mode || '—'}</strong></div>
                      <div>Payment Mode: <strong>{selectedTx.payment_mode || '—'}</strong></div>
                      <div>Card: <strong>{selectedTx.card_bank || '—'} {selectedTx.card_last4 ? `****${selectedTx.card_last4}` : ''}</strong></div>
                      <div>Amount: <strong>{fmt(selectedTx.amount)}</strong> · Settled: <strong>{fmt(selectedTx.settled_amount)}</strong></div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <input type="text" placeholder="Withdrawal (Payin) Txn ID"
                      disabled={txnIds.withdrawal_verified}
                      value={txnIds.withdrawal_txn_id}
                      onChange={e => setTxnIds(p => ({ ...p, withdrawal_txn_id: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, background: txnIds.withdrawal_verified ? '#e2e8f0' : '#fff' }} />
                    <input type="number" step="0.01" placeholder="Withdrawal Amount (₹)"
                      disabled={txnIds.withdrawal_verified}
                      value={txnIds.withdrawal_amount}
                      onChange={e => setTxnIds(p => ({ ...p, withdrawal_amount: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, background: txnIds.withdrawal_verified ? '#e2e8f0' : '#fff' }} />
                    {(() => {
                      const diff = txnIds.withdrawal_amount !== '' ? Math.abs(Number(txnIds.withdrawal_amount) - Number(selectedTx.amount || 0)) : 0
                      const overLimit = txnIds.withdrawal_amount !== '' && diff > 10
                      return (
                        <>
                          {overLimit && (
                            <div style={{ fontSize: 11, color: '#dc2626', fontWeight: 700 }}>
                              Not acceptable: difference is {fmt(diff)} (max ₹10 allowed)
                            </div>
                          )}
                          <button type="button" disabled={txnIds.withdrawal_verified || overLimit} onClick={() => setTxnIds(p => ({ ...p, withdrawal_verified: true }))} style={{
                            padding: '7px 12px', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: 12,
                            cursor: (txnIds.withdrawal_verified || overLimit) ? 'not-allowed' : 'pointer',
                            background: txnIds.withdrawal_verified ? '#16a34a' : overLimit ? '#fecaca' : '#e2e8f0',
                            color: txnIds.withdrawal_verified ? '#fff' : overLimit ? '#991b1b' : '#334155'
                          }}>
                            {txnIds.withdrawal_verified ? '🔒 Withdrawal Verified' : 'Verify Withdrawal'}
                          </button>
                        </>
                      )
                    })()}
                  </div>
                </div>

                {/* Section 3: Charges Amount Collected */}
                <div style={{
                  background: txnIds.charges_verified ? '#f0fdf4' : '#f8fafc',
                  border: txnIds.charges_verified ? '1.5px solid #16a34a' : '1px solid #e2e8f0',
                  borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12,
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)', transition: 'all 0.2s ease'
                }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>3. Charges Amount Collected</div>
                    <div style={{ fontSize: 12, color: '#475569', display: 'grid', gap: 4 }}>
                      <div>Charges: <strong>{selectedTx.charges_pct || selectedTx.charge_pct || 0}% ({fmt(selectedTx.charges_amount)})</strong></div>
                      <div>Total Collected: <strong>{fmt(selectedTx.total_collected)}</strong></div>
                      <div>Mode: <strong>{selectedTx.payment_mode || selectedTx.received_mode || '—'}</strong></div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <input type="text" placeholder="Collection / UTR Txn ID"
                      disabled={txnIds.charges_verified}
                      value={txnIds.collection_txn_id}
                      onChange={e => setTxnIds(p => ({ ...p, collection_txn_id: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, background: txnIds.charges_verified ? '#e2e8f0' : '#fff' }} />
                    <input type="number" step="0.01" placeholder="Charges Collected Amount (₹)"
                      disabled={txnIds.charges_verified}
                      value={txnIds.charges_amount}
                      onChange={e => setTxnIds(p => ({ ...p, charges_amount: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, background: txnIds.charges_verified ? '#e2e8f0' : '#fff' }} />
                    {(() => {
                      const expected = Number(selectedTx.total_collected ?? selectedTx.charges_amount ?? 0)
                      const diff = txnIds.charges_amount !== '' ? Math.abs(Number(txnIds.charges_amount) - expected) : 0
                      const overLimit = txnIds.charges_amount !== '' && diff > 10
                      return (
                        <>
                          {overLimit && (
                            <div style={{ fontSize: 11, color: '#dc2626', fontWeight: 700 }}>
                              Not acceptable: difference is {fmt(diff)} (max ₹10 allowed)
                            </div>
                          )}
                          <button type="button" disabled={txnIds.charges_verified || overLimit} onClick={() => setTxnIds(p => ({ ...p, charges_verified: true }))} style={{
                            padding: '7px 12px', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: 12,
                            cursor: (txnIds.charges_verified || overLimit) ? 'not-allowed' : 'pointer',
                            background: txnIds.charges_verified ? '#16a34a' : overLimit ? '#fecaca' : '#e2e8f0',
                            color: txnIds.charges_verified ? '#fff' : overLimit ? '#991b1b' : '#334155'
                          }}>
                            {txnIds.charges_verified ? '🔒 Charges Verified' : 'Verify Charges'}
                          </button>
                        </>
                      )
                    })()}
                  </div>
                </div>

                {/* Section 4: Amount Sent to Customer */}
                {Number(selectedTx.settled_amount || 0) > 0 && (
                <div style={{
                  background: txnIds.payout_verified ? '#f0fdf4' : '#f8fafc',
                  border: txnIds.payout_verified ? '1.5px solid #16a34a' : '1px solid #e2e8f0',
                  borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12,
                  boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)', transition: 'all 0.2s ease'
                }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>4. Amount Sent to Customer</div>
                    <div style={{ fontSize: 12, color: '#475569', display: 'grid', gap: 4 }}>
                      <div>Settled Amount: <strong>{fmt(selectedTx.settled_amount)}</strong></div>
                      <div>Payment Mode: <strong>{selectedTx.payment_mode || '—'}</strong></div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <input type="text" placeholder="Payout / Sent Txn ID"
                      disabled={txnIds.payout_verified}
                      value={txnIds.payout_txn_id}
                      onChange={e => setTxnIds(p => ({ ...p, payout_txn_id: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, background: txnIds.payout_verified ? '#e2e8f0' : '#fff' }} />
                    <input type="number" step="0.01" placeholder="Payment Fee (₹)"
                      disabled={txnIds.payout_verified}
                      value={txnIds.payout_fee}
                      onChange={e => setTxnIds(p => ({ ...p, payout_fee: e.target.value }))}
                      style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12, background: txnIds.payout_verified ? '#e2e8f0' : '#fff' }} />
                    <button type="button" disabled={txnIds.payout_verified} onClick={() => setTxnIds(p => ({ ...p, payout_verified: true }))} style={{
                      padding: '7px 12px', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: 12,
                      cursor: txnIds.payout_verified ? 'not-allowed' : 'pointer',
                      background: txnIds.payout_verified ? '#16a34a' : '#e2e8f0',
                      color: txnIds.payout_verified ? '#fff' : '#334155'
                    }}>
                      {txnIds.payout_verified ? '🔒 Amount Sent Verified' : 'Verify Amount Sent'}
                    </button>
                  </div>
                </div>
                )}
              </div>

              {/* All fields grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, marginBottom: 20 }}>
                {Object.entries(selectedTx)
                  .filter(([k, v]) =>
                    v !== null && v !== undefined && v !== '' &&
                    !['id','employee_id','customer_id','customer_card_id','is_edited','cust_pan','cust_aadhar','verified_by','verification_details',
                      'verified_at','verification_notes','verification_status','created_at','updated_at',
                      'service_type','amount','customer_name','cust_name','employee_name','branch','profit'].includes(k)
                  )
                  .map(([k, v]) => {
                    const label = k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
                    const isMoney = /(amount|profit|charge|collected|inflow|outflow|remaining|settled)/i.test(k) && !/pct/i.test(k)
                    const val = isMoney ? fmt(v) : /pct/i.test(k) ? `${v}%` : (typeof v === 'object' ? JSON.stringify(v) : String(v))
                    return (
                      <div key={k} style={{
                        background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px',
                        ...(String(val).length > 30 ? { gridColumn: '1 / -1' } : {})
                      }}>
                        <div style={{ fontSize: 10, color: '#64748b', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>{label}</div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', wordBreak: 'break-word' }}>{val}</div>
                      </div>
                    )
                  })}
              </div>

              <div style={{ marginBottom: 14 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 8, color: '#334155' }}>
                    Quick Rejection Reasons
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {REJECT_REASONS.map(r => (
                      <button type="button" key={r} onClick={() => setNote(r)} style={{
                        padding: '5px 10px', borderRadius: 16, fontSize: 12, cursor: 'pointer',
                        border: note === r ? '1px solid #dc2626' : '1px solid #cbd5e1',
                        background: note === r ? '#fef2f2' : '#fff',
                        color: note === r ? '#dc2626' : '#475569', fontWeight: 500
                      }}>{r}</button>
                    ))}
                  </div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 6, color: '#334155' }}>
                    Verification Note / Reason
                  </label>
                  <textarea rows={3} value={note} onChange={e => setNote(e.target.value)}
                    placeholder="Enter verification note or reason for rejection..."
                    style={{ width: '100%', padding: 10, borderRadius: 10, border: '1px solid #cbd5e1', fontSize: 14, resize: 'vertical', boxSizing: 'border-box' }} />
                </div>

                {modalError && (
                  <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: 8, marginBottom: 14, fontSize: 13, fontWeight: 600 }}>
                    ❌ {modalError}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                  <button type="button" onClick={() => setSelectedTx(null)} style={{
                    padding: '11px 20px', borderRadius: 10, border: '1px solid #cbd5e1',
                    background: '#f8fafc', color: '#475569', fontWeight: 600, cursor: 'pointer', fontSize: 14
                  }}>Cancel</button>
                  <button type="button" disabled={submitting || !canVerify} onClick={() => handleVerify('missed')} style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6, padding: '11px 20px',
                    borderRadius: 10, border: 'none', background: submitting || !canVerify ? '#f1f5f9' : '#dc2626',
                    color: submitting || !canVerify ? '#94a3b8' : '#fff', fontWeight: 700,
                    cursor: submitting || !canVerify ? 'not-allowed' : 'pointer', fontSize: 14
                  }}>
                    <MdCancel size={18} /> {submitting ? 'Processing...' : 'Reject / Missed'}
                  </button>
                  <button type="button" disabled={submitting || !canVerify} onClick={() => handleVerify('verified')} style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6, padding: '11px 20px',
                    borderRadius: 10, border: 'none', background: submitting || !canVerify ? '#f1f5f9' : '#16a34a',
                    color: submitting || !canVerify ? '#94a3b8' : '#fff', fontWeight: 700,
                    cursor: submitting || !canVerify ? 'not-allowed' : 'pointer', fontSize: 14
                  }}>
                    <MdCheckCircle size={18} /> {submitting ? 'Processing...' : 'Accept & Verify'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
