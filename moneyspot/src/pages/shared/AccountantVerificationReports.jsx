import { useState, useEffect } from 'react'
import config from '../../config'
import { getCurrentToken } from '../../utils/tokenUtils'
import { exportToExcel, exportToPDF } from '../../utils/exportUtils'

export default function AccountantVerificationReports({ Sidebar }) {
  const today = new Date().toISOString().split('T')[0]
  const [tab, setTab] = useState('pending')
  const [reports, setReports] = useState([])
  const [transactions, setTransactions] = useState([])
  const [discrepancies, setDiscrepancies] = useState([])
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [selectedTx, setSelectedTx] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    const headers = { Authorization: `Bearer ${getCurrentToken()}` }
    Promise.all([
      fetch(`${config.API_URL}/accountant/admin/daily-reports`, { headers }).then(r => r.ok ? r.json() : []),
      fetch(`${config.API_URL}/accountant/admin/verified-transactions`, { headers }).then(r => r.ok ? r.json() : []),
      fetch(`${config.API_URL}/accountant/missed-entries`, { headers }).then(r => r.ok ? r.json() : [])
    ])
      .then(([rep, tx, disc]) => {
        setReports(rep)
        setTransactions(tx)
        setDiscrepancies(disc)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`

  const isVerificationComplete = (tx) => {
    const vd = tx.verification_details || {}
    const needsBill = tx.service_type?.toLowerCase().includes('bill') || Number(tx.bill_amount || 0) > 0
    const needsWithdrawal = tx.service_type?.toLowerCase().includes('withdrawal') || !!tx.platform
    const needsPayout = Number(tx.settled_amount || 0) > 0
    if (needsBill && !vd.bill_verified) return false
    if (needsWithdrawal && !vd.withdrawal_verified) return false
    if (!vd.charges_verified) return false
    if (needsPayout && !vd.payout_verified) return false
    return true
  }

  const inDateRange = (dStr) => {
    if (!dStr) return true
    const d = new Date(dStr).toISOString().split('T')[0]
    if (fromDate && d < fromDate) return false
    if (toDate && d > toDate) return false
    return true
  }
  const filteredReports = reports.filter(r => inDateRange(r.report_date))
  const filteredTx = transactions.filter(t => inDateRange(t.created_at) && (t.verification_status || 'pending') === tab)

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#f1f5f9' }}>
      <Sidebar />
      <main className="sa-main" style={{ flex: 1, padding: 24, color: '#0f172a' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h1 style={{ margin: '0 0 6px', fontSize: 24, fontWeight: 700 }}>Accountant Verifications &amp; Daily Reports</h1>
            <p style={{ margin: 0, color: '#64748b' }}>
              View verified/missed transactions and daily verification reports submitted by accountants
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => {
              if (tab === 'reports') {
                exportToExcel('accountant-daily-reports',
                  ['Date', 'Branch', 'Accountant', 'Total', 'Verified', 'Missed', 'Verified Fund', 'Opening', 'Closing', 'Notes'],
                  filteredReports.map(r => [String(r.report_date).slice(0, 10), r.branch, r.accountant_name, r.total_transactions, r.verified_count, r.missed_count, r.verified_amount, r.opening_balance, r.closing_balance, r.notes || '-']))
              } else {
                exportToExcel(`accountant-${tab}-transactions`,
                  ['ID', 'Date', 'Branch', 'Customer', 'Service', 'Amount', 'Status', 'Verified By', 'Notes'],
                  filteredTx.map(tx => [tx.id, new Date(tx.created_at).toLocaleDateString('en-IN'), tx.branch, tx.customer_name, tx.service_type, tx.amount, tx.verification_status || 'pending', tx.verified_by_name || '-', tx.verification_notes || '-']))
              }
            }} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #16a34a', background: '#f0fdf4', color: '#166534', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export Excel
            </button>
            <button type="button" onClick={() => {
              if (tab === 'reports') {
                exportToPDF('Accountant Daily Reports',
                  ['Date', 'Branch', 'Accountant', 'Total', 'Verified', 'Missed', 'Verified Fund'],
                  filteredReports.map(r => [String(r.report_date).slice(0, 10), r.branch, r.accountant_name, r.total_transactions, r.verified_count, r.missed_count, fmt(r.verified_amount)]))
              } else {
                exportToPDF(`Accountant ${tab} Transactions`,
                  ['ID', 'Date', 'Branch', 'Customer', 'Service', 'Amount', 'Status', 'Verified By'],
                  filteredTx.map(tx => [`#${tx.id}`, new Date(tx.created_at).toLocaleDateString('en-IN'), tx.branch, tx.customer_name, tx.service_type, fmt(tx.amount), tx.verification_status || 'pending', tx.verified_by_name || '-']))
              }
            }} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #dc2626', background: '#fef2f2', color: '#991b1b', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export PDF
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
          <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>From</span>
          <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff' }} />
          <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>To</span>
          <input type="date" value={toDate} onChange={e => setToDate(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff' }} />
          {(fromDate || toDate) && (
            <button type="button" onClick={() => { setFromDate(''); setToDate('') }}
              style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
              All Dates
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
          <button onClick={() => setTab('pending')} style={{
            padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 600,
            background: tab === 'pending' ? '#d97706' : '#e2e8f0', color: tab === 'pending' ? '#fff' : '#334155'
          }}>Pending ({transactions.filter(t => !t.verification_status || t.verification_status === 'pending').length})</button>
          <button onClick={() => setTab('verified')} style={{
            padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 600,
            background: tab === 'verified' ? '#16a34a' : '#e2e8f0', color: tab === 'verified' ? '#fff' : '#334155'
          }}>Approved ({transactions.filter(t => t.verification_status === 'verified').length})</button>
          <button onClick={() => setTab('missed')} style={{
            padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 600,
            background: tab === 'missed' ? '#dc2626' : '#e2e8f0', color: tab === 'missed' ? '#fff' : '#334155'
          }}>Mismatched / Rejected ({transactions.filter(t => t.verification_status === 'missed').length})</button>
          <button onClick={() => setTab('reports')} style={{
            padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 600,
            background: tab === 'reports' ? '#2563eb' : '#e2e8f0', color: tab === 'reports' ? '#fff' : '#334155'
          }}>Daily Reports ({reports.length})</button>
          <button onClick={() => setTab('platform_employee')} style={{
            padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 600,
            background: tab === 'platform_employee' ? '#7c3aed' : '#e2e8f0', color: tab === 'platform_employee' ? '#fff' : '#334155'
          }}>Platform &amp; Employee Report</button>
          <button onClick={() => setTab('discrepancies')} style={{
            padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 600,
            background: tab === 'discrepancies' ? '#be123c' : '#e2e8f0', color: tab === 'discrepancies' ? '#fff' : '#334155'
          }}>Wallet Discrepancies ({discrepancies.filter(d => d.status !== 'resolved').length})</button>
        </div>

        <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 1px 4px rgba(0,0,0,0.06)', overflowX: 'auto' }}>
          {loading ? (
            <div style={{ padding: 24, textAlign: 'center' }}>Loading...</div>
          ) : tab === 'platform_employee' ? (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: 12 }}>Platform</th>
                  <th style={{ padding: 12 }}>Employee</th>
                  <th style={{ padding: 12 }}>Branch</th>
                  <th style={{ padding: 12 }}>Total Txns</th>
                  <th style={{ padding: 12 }}>Verified</th>
                  <th style={{ padding: 12 }}>Incomplete</th>
                  <th style={{ padding: 12 }}>Rejected</th>
                  <th style={{ padding: 12 }}>Pending</th>
                  <th style={{ padding: 12 }}>Verified Fund</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const map = new Map()
                  transactions.filter(t => inDateRange(t.created_at)).forEach(t => {
                    const plat = t.platform || t.payment_mode || 'Other'
                    const emp = t.employee_name || 'Unknown'
                    const br = t.branch || '-'
                    const key = `${plat}__${emp}__${br}`
                    if (!map.has(key)) {
                      map.set(key, { plat, emp, br, total: 0, verified: 0, incomplete: 0, missed: 0, pending: 0, verifiedAmt: 0 })
                    }
                    const row = map.get(key)
                    row.total += 1
                    const st = t.verification_status || 'pending'
                    if (st === 'verified') {
                      row.verified += 1
                      row.verifiedAmt += Number(t.amount || 0)
                      if (!isVerificationComplete(t)) row.incomplete += 1
                    } else if (st === 'missed') {
                      row.missed += 1
                    } else {
                      row.pending += 1
                    }
                  })
                  const list = Array.from(map.values())
                  if (list.length === 0) {
                    return <tr><td colSpan={9} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No transactions found for selected dates.</td></tr>
                  }
                  return list.map((r, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: 12, fontWeight: 700 }}>{r.plat}</td>
                      <td style={{ padding: 12, fontWeight: 600 }}>{r.emp}</td>
                      <td style={{ padding: 12 }}>{r.br}</td>
                      <td style={{ padding: 12, fontWeight: 600 }}>{r.total}</td>
                      <td style={{ padding: 12, color: '#16a34a', fontWeight: 700 }}>{r.verified}</td>
                      <td style={{ padding: 12, color: '#d97706', fontWeight: 700 }}>{r.incomplete}</td>
                      <td style={{ padding: 12, color: '#dc2626', fontWeight: 700 }}>{r.missed}</td>
                      <td style={{ padding: 12, color: '#64748b', fontWeight: 600 }}>{r.pending}</td>
                      <td style={{ padding: 12, fontWeight: 700 }}>{fmt(r.verifiedAmt)}</td>
                    </tr>
                  ))
                })()}
              </tbody>
            </table>
          ) : tab === 'discrepancies' ? (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: 12 }}>Date</th>
                  <th style={{ padding: 12 }}>Branch</th>
                  <th style={{ padding: 12 }}>Type</th>
                  <th style={{ padding: 12 }}>Wallet</th>
                  <th style={{ padding: 12 }}>MoneySpot Amt</th>
                  <th style={{ padding: 12 }}>Actual Wallet</th>
                  <th style={{ padding: 12 }}>Difference</th>
                  <th style={{ padding: 12 }}>Status</th>
                  <th style={{ padding: 12 }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {discrepancies.length === 0 ? (
                  <tr><td colSpan={9} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No wallet discrepancies reported.</td></tr>
                ) : discrepancies.map(d => (
                  <tr key={d.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12 }}>{String(d.txn_date || d.created_at).slice(0, 10)}</td>
                    <td style={{ padding: 12, fontWeight: 600 }}>{d.branch}</td>
                    <td style={{ padding: 12 }}>{d.discrepancy_type === 'unrecorded' ? 'Unrecorded' : 'Amount Mismatch'}</td>
                    <td style={{ padding: 12 }}>{d.wallet_platform}</td>
                    <td style={{ padding: 12 }}>{fmt(d.recorded_amount)}</td>
                    <td style={{ padding: 12, fontWeight: 700 }}>{fmt(d.actual_wallet_amount)}</td>
                    <td style={{ padding: 12, fontWeight: 800, color: '#dc2626' }}>{fmt(d.difference_amount)}</td>
                    <td style={{ padding: 12 }}>
                      <span style={{
                        padding: '3px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600,
                        background: d.status === 'resolved' ? '#dcfce7' : '#fef3c7',
                        color: d.status === 'resolved' ? '#166534' : '#92400e'
                      }}>{d.status || 'open'}</span>
                    </td>
                    <td style={{ padding: 12 }}>
                      {d.status !== 'resolved' && (
                        <button type="button" onClick={async () => {
                          const res = await fetch(`${config.API_URL}/accountant/missed-entries/${d.id}/resolve`, {
                            method: 'PATCH',
                            headers: { Authorization: `Bearer ${getCurrentToken()}` }
                          })
                          if (res.ok) setDiscrepancies(prev => prev.map(x => x.id === d.id ? { ...x, status: 'resolved' } : x))
                        }} style={{
                          padding: '5px 10px', borderRadius: 6, border: 'none', background: '#16a34a', color: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600
                        }}>Mark Resolved</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === 'reports' ? (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: 12 }}>Date</th>
                  <th style={{ padding: 12 }}>Branch</th>
                  <th style={{ padding: 12 }}>Accountant</th>
                  <th style={{ padding: 12 }}>Total</th>
                  <th style={{ padding: 12 }}>Verified</th>
                  <th style={{ padding: 12 }}>Missed</th>
                  <th style={{ padding: 12 }}>Verified Fund</th>
                  <th style={{ padding: 12 }}>Opening / Closing</th>
                  <th style={{ padding: 12 }}>Notes</th>
                </tr>
              </thead>
              <tbody>
                {reports.length === 0 ? (
                  <tr><td colSpan={9} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No daily reports submitted yet.</td></tr>
                ) : reports.map(r => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12 }}>{String(r.report_date).slice(0, 10)}</td>
                    <td style={{ padding: 12, fontWeight: 600 }}>{r.branch}</td>
                    <td style={{ padding: 12 }}>{r.accountant_name}</td>
                    <td style={{ padding: 12 }}>{r.total_transactions}</td>
                    <td style={{ padding: 12, color: '#16a34a', fontWeight: 600 }}>{r.verified_count}</td>
                    <td style={{ padding: 12, color: '#dc2626', fontWeight: 600 }}>{r.missed_count}</td>
                    <td style={{ padding: 12, fontWeight: 700 }}>{fmt(r.verified_amount)}</td>
                    <td style={{ padding: 12 }}>{fmt(r.opening_balance)} / {fmt(r.closing_balance)}</td>
                    <td style={{ padding: 12 }}>{r.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: 12 }}>ID</th>
                  <th style={{ padding: 12 }}>Branch</th>
                  <th style={{ padding: 12 }}>Customer</th>
                  <th style={{ padding: 12 }}>Service</th>
                  <th style={{ padding: 12 }}>Amount</th>
                  <th style={{ padding: 12 }}>Status</th>
                  <th style={{ padding: 12 }}>Verified By</th>
                  <th style={{ padding: 12 }}>Verified At</th>
                  <th style={{ padding: 12 }}>Notes</th>
                </tr>
              </thead>
              <tbody>
                {transactions.filter(tx => {
                  const st = tx.verification_status || 'pending'
                  return st === tab
                }).length === 0 ? (
                  <tr><td colSpan={9} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No transactions in this category.</td></tr>
                ) : transactions.filter(tx => (tx.verification_status || 'pending') === tab).map(tx => (
                  <tr key={tx.id} onClick={() => setSelectedTx(tx)} style={{ borderBottom: '1px solid #f1f5f9', cursor: 'pointer' }}>
                    <td style={{ padding: 12 }}>#{tx.id}</td>
                    <td style={{ padding: 12 }}>{tx.branch}</td>
                    <td style={{ padding: 12, fontWeight: 600 }}>{tx.customer_name}</td>
                    <td style={{ padding: 12 }}>{tx.service_type}</td>
                    <td style={{ padding: 12, fontWeight: 700 }}>{fmt(tx.amount)}</td>
                    <td style={{ padding: 12 }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{
                          padding: '3px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600,
                          background: tx.verification_status === 'verified' ? '#dcfce7' : tx.verification_status === 'missed' ? '#fee2e2' : '#fef3c7',
                          color: tx.verification_status === 'verified' ? '#166534' : tx.verification_status === 'missed' ? '#991b1b' : '#92400e'
                        }}>{tx.verification_status || 'pending'}</span>
                        {tx.verification_status === 'verified' && !isVerificationComplete(tx) && (
                          <span style={{
                            padding: '3px 8px', borderRadius: 12, fontSize: 11, fontWeight: 700,
                            background: '#fef3c7', color: '#92400e', border: '1px solid #f59e0b'
                          }}>⚠️ Incomplete</span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: 12 }}>{tx.verified_by_name || '-'}</td>
                    <td style={{ padding: 12 }}>{tx.verified_at ? new Date(tx.verified_at).toLocaleString('en-IN') : '-'}</td>
                    <td style={{ padding: 12 }}>{tx.verification_notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {selectedTx && (
          <div onClick={() => setSelectedTx(null)} style={{
            position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16
          }}>
            <div onClick={e => e.stopPropagation()} style={{
              background: '#fff', borderRadius: 18, padding: 24, width: '100%', maxWidth: 820,
              boxShadow: '0 25px 60px rgba(15, 23, 42, 0.25)', maxHeight: '90vh', overflowY: 'auto'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Transaction #{selectedTx.id} — Verification Details</h2>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                    {selectedTx.branch} · {selectedTx.customer_name} · {selectedTx.service_type} · {fmt(selectedTx.amount)}
                  </div>
                </div>
                <button onClick={() => setSelectedTx(null)} style={{
                  background: '#f1f5f9', border: 'none', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontWeight: 700
                }}>Close</button>
              </div>

              {(() => {
                const vd = selectedTx.verification_details || {}
                const cardStyle = (ok) => ({
                  background: ok ? '#f0fdf4' : '#f8fafc',
                  border: ok ? '1.5px solid #16a34a' : '1px solid #e2e8f0',
                  borderRadius: 12, padding: 14, fontSize: 13
                })
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 16 }}>
                    <div style={cardStyle(vd.bill_verified)}>
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>1. Bill Paid {vd.bill_verified ? '🔒' : ''}</div>
                      <div>Txn ID: <strong>{vd.bill_pay_txn_id || '—'}</strong></div>
                      <div>Status: <strong>{vd.bill_verified ? 'Verified' : 'Not Verified'}</strong></div>
                    </div>
                    <div style={cardStyle(vd.withdrawal_verified)}>
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>2. Amount Withdrawal {vd.withdrawal_verified ? '🔒' : ''}</div>
                      <div>Txn ID: <strong>{vd.withdrawal_txn_id || '—'}</strong></div>
                      <div>Amount: <strong>{vd.withdrawal_amount ? fmt(vd.withdrawal_amount) : '—'}</strong></div>
                      <div>Status: <strong>{vd.withdrawal_verified ? 'Verified' : 'Not Verified'}</strong></div>
                    </div>
                    <div style={cardStyle(vd.charges_verified)}>
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>3. Charges Collected {vd.charges_verified ? '🔒' : ''}</div>
                      <div>Txn ID: <strong>{vd.collection_txn_id || '—'}</strong></div>
                      <div>Amount: <strong>{vd.charges_amount ? fmt(vd.charges_amount) : '—'}</strong></div>
                      <div>Status: <strong>{vd.charges_verified ? 'Verified' : 'Not Verified'}</strong></div>
                    </div>
                    <div style={cardStyle(vd.payout_verified)}>
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>4. Amount Sent to Customer {vd.payout_verified ? '🔒' : ''}</div>
                      <div>Txn ID: <strong>{vd.payout_txn_id || '—'}</strong></div>
                      <div>Payment Fee: <strong>{vd.payout_fee ? fmt(vd.payout_fee) : '—'}</strong></div>
                      <div>Status: <strong>{vd.payout_verified ? 'Verified' : 'Not Verified'}</strong></div>
                    </div>
                  </div>
                )
              })()}

              <div style={{ background: '#f8fafc', padding: 12, borderRadius: 10, fontSize: 13, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div><strong>Verified By:</strong> {selectedTx.verified_by_name || '—'}</div>
                  <div><strong>Verified At:</strong> {selectedTx.verified_at ? new Date(selectedTx.verified_at).toLocaleString('en-IN') : '—'}</div>
                  <div><strong>Notes / Reason:</strong> {selectedTx.verification_notes || '—'}</div>
                </div>
                {selectedTx.verification_status && selectedTx.verification_status !== 'pending' && (
                  <button type="button" onClick={async () => {
                    if (!window.confirm(`Reopen Transaction #${selectedTx.id} back to Pending?`)) return
                    const res = await fetch(`${config.API_URL}/accountant/transactions/${selectedTx.id}/verify`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentToken()}` },
                      body: JSON.stringify({ status: 'pending', notes: 'Reopened by Admin/SuperAdmin' })
                    })
                    if (res.ok) {
                      setTransactions(prev => prev.map(t => t.id === selectedTx.id ? { ...t, verification_status: 'pending', verification_notes: 'Reopened by Admin/SuperAdmin' } : t))
                      setSelectedTx(null)
                    }
                  }} style={{
                    padding: '8px 14px', borderRadius: 8, border: '1px solid #f59e0b',
                    background: '#fffbeb', color: '#92400e', fontWeight: 700, cursor: 'pointer', fontSize: 12
                  }}>
                    Reopen to Pending
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
