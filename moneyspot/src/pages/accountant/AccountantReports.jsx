import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AccountantSidebar from '../../components/accountant/AccountantSidebar'
import config from '../../config'
import { getCurrentToken, getUserByRole } from '../../utils/tokenUtils'
import { exportToExcel, exportToPDF } from '../../utils/exportUtils'
import { useAccountantFetch, invalidateAccountantCache } from '../../hooks/useAccountant'
import './Accountant.css'

export default function AccountantReports() {
  const today = new Date().toISOString().split('T')[0]
  const [fromDate, setFromDate] = useState(today)
  const [toDate, setToDate] = useState(today)
  const [filterEmployee, setFilterEmployee] = useState('')
  const [filterPlatform, setFilterPlatform] = useState('')

  const dateQs = new URLSearchParams()
  if (fromDate) dateQs.set('from', fromDate)
  if (toDate) dateQs.set('to', toDate)
  const qs = dateQs.toString() ? `?${dateQs.toString()}` : ''

  const { data: repData, loading: repLoading, refetch: refetchRep } = useAccountantFetch('/accountant/daily-reports')
  const { data: txData, loading: txLoading, refetch: refetchTx } = useAccountantFetch(`/accountant/transactions?status=all${dateQs.toString() ? `&${dateQs.toString()}` : ''}`)
  const { data: empData, loading: empLoading, refetch: refetchEmp } = useAccountantFetch(`/accountant/employee-reports${qs}`)
  const { data: platData, loading: platLoading, refetch: refetchPlat } = useAccountantFetch(`/accountant/platform-reports${qs}`)
  const reports = Array.isArray(repData) ? repData : []
  const transactions = Array.isArray(txData) ? txData : []
  const employeeReports = Array.isArray(empData) ? empData : []
  const platformReports = Array.isArray(platData) ? platData : []
  const loading = repLoading || txLoading || empLoading || platLoading
  const [tab, setTab] = useState('employees')
  const [filterBranch, setFilterBranch] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterSearch, setFilterSearch] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [msg, setMsg] = useState('')
  const user = getUserByRole('accountant')
  const navigate = useNavigate()
  const branches = Array.isArray(user?.assigned_branches) ? user.assigned_branches : []

  const [form, setForm] = useState({
    branch: branches[0] || '',
    report_date: new Date().toISOString().split('T')[0],
    opening_balance: '',
    closing_balance: '',
    notes: ''
  })

  const fetchReports = () => {
    invalidateAccountantCache('/accountant/')
    refetchRep()
    refetchTx()
    refetchEmp()
    refetchPlat()
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setMsg('')
    setSubmitting(true)
    try {
      const res = await fetch(`${config.API_URL}/accountant/daily-reports`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getCurrentToken()}`
        },
        body: JSON.stringify(form)
      })
      if (res.ok) {
        setMsg('Daily verification report submitted to Admin & SuperAdmin')
        fetchReports()
      }
    } finally {
      setSubmitting(false)
    }
  }

  const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: '#f1f5f9' }}>
      <AccountantSidebar />
      <main className="sa-main" style={{ flex: 1, padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>Daily Verification Reports</h1>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => exportToExcel(
              'accountant-daily-reports',
              ['Date', 'Branch', 'Total Txns', 'Verified', 'Missed', 'Pending', 'Verified Fund', 'Opening', 'Closing', 'Notes'],
              reports.map(r => [String(r.report_date).slice(0, 10), r.branch, r.total_transactions, r.verified_count, r.missed_count, r.pending_count, r.verified_amount, r.opening_balance, r.closing_balance, r.notes || '-'])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #16a34a', background: '#f0fdf4', color: '#166534', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export Excel
            </button>
            <button type="button" onClick={() => exportToPDF(
              'Daily Verification Reports',
              ['Date', 'Branch', 'Total', 'Verified', 'Missed', 'Pending', 'Verified Fund', 'Opening / Closing'],
              reports.map(r => [String(r.report_date).slice(0, 10), r.branch, r.total_transactions, r.verified_count, r.missed_count, r.pending_count, fmt(r.verified_amount), `${fmt(r.opening_balance)} / ${fmt(r.closing_balance)}`])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #dc2626', background: '#fef2f2', color: '#991b1b', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export PDF
            </button>
          </div>
        </div>

        {msg && <div style={{ background: '#dcfce7', color: '#166534', padding: '10px 14px', borderRadius: 8, marginBottom: 16 }}>{msg}</div>}

        <form onSubmit={handleSubmit} style={{
          background: '#fff', padding: 20, borderRadius: 12, marginBottom: 20,
          boxShadow: '0 1px 4px rgba(0,0,0,0.06)', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, alignItems: 'end'
        }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Branch</label>
            <select required value={form.branch} onChange={e => setForm({ ...form, branch: e.target.value })}
              style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }}>
              <option value="">Select Branch</option>
              {branches.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Report Date</label>
            <input type="date" required value={form.report_date} onChange={e => setForm({ ...form, report_date: e.target.value })}
              style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Opening Balance</label>
            <input type="number" step="0.01" value={form.opening_balance} onChange={e => setForm({ ...form, opening_balance: e.target.value })}
              style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Closing Balance</label>
            <input type="number" step="0.01" value={form.closing_balance} onChange={e => setForm({ ...form, closing_balance: e.target.value })}
              style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Notes</label>
            <input type="text" placeholder="Summary notes..." value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })}
              style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }} />
          </div>
          <button type="submit" disabled={submitting} style={{
            padding: '9px 16px', borderRadius: 6, border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600,
            cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.65 : 1
          }}>{submitting ? 'Submitting...' : 'Submit Daily Report'}</button>
        </form>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
          <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>From</span>
          <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff' }} />
          <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>To</span>
          <input type="date" value={toDate} onChange={e => setToDate(e.target.value)}
            style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff' }} />
          {(fromDate || toDate || filterEmployee || filterPlatform) && (
            <button type="button" onClick={() => { setFromDate(''); setToDate(''); setFilterEmployee(''); setFilterPlatform('') }}
              style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
              All Dates / Clear
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setTab('employees')} className={tab === 'employees' ? 'acc-btn-primary' : ''}
            style={tab !== 'employees' ? { padding: '9px 16px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' } : undefined}>
            Employee-wise Report ({employeeReports.length})
          </button>
          <button type="button" onClick={() => setTab('platforms')} className={tab === 'platforms' ? 'acc-btn-primary' : ''}
            style={tab !== 'platforms' ? { padding: '9px 16px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' } : undefined}>
            Platform / Wallet-wise ({platformReports.length})
          </button>
          <button type="button" onClick={() => setTab('platform_employee')} className={tab === 'platform_employee' ? 'acc-btn-primary' : ''}
            style={tab !== 'platform_employee' ? { padding: '9px 16px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' } : undefined}>
            Platform &amp; Employee
          </button>
          <button type="button" onClick={() => setTab('transactions')} className={tab === 'transactions' ? 'acc-btn-primary' : ''}
            style={tab !== 'transactions' ? { padding: '9px 16px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' } : undefined}>
            All Transactions &amp; Status ({transactions.length})
          </button>
          <button type="button" onClick={() => setTab('reports')} className={tab === 'reports' ? 'acc-btn-primary' : ''}
            style={tab !== 'reports' ? { padding: '9px 16px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' } : undefined}>
            Submitted Daily Reports ({reports.length})
          </button>
        </div>

        {tab === 'employees' ? (
          <div className="acc-card">
            <table className="acc-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Branch</th>
                  <th>Total Txns</th>
                  <th>Verified (Approved)</th>
                  <th>Unverified (Pending)</th>
                  <th>Rejected (Missed)</th>
                  <th>Verified Fund</th>
                  <th>Verification %</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [1, 2, 3, 4].map(i => (
                    <tr key={i}><td colSpan={8} style={{ padding: '10px 14px' }}><div className="acc-skeleton acc-skeleton-row" /></td></tr>
                  ))
                ) : employeeReports.length === 0 ? (
                  <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No employee transactions found.</td></tr>
                ) : employeeReports.map(emp => {
                  const total = Number(emp.total_txns || 0)
                  const ver = Number(emp.verified_count || 0)
                  const pct = total > 0 ? Math.round((ver / total) * 100) : 0
                  return (
                    <tr key={emp.employee_id} style={{ cursor: 'pointer' }} onClick={() => {
                      setFilterEmployee(emp.employee_name || '')
                      setFilterPlatform('')
                      setFilterBranch(emp.branch || 'all')
                      setTab('transactions')
                    }}>
                      <td style={{ fontWeight: 700 }}>{emp.employee_name}</td>
                      <td>{emp.branch}</td>
                      <td style={{ fontWeight: 600 }}>{total}</td>
                      <td style={{ color: '#16a34a', fontWeight: 700 }}>{ver}</td>
                      <td style={{ color: '#d97706', fontWeight: 700 }}>{emp.pending_count}</td>
                      <td style={{ color: '#dc2626', fontWeight: 700 }}>{emp.missed_count}</td>
                      <td style={{ fontWeight: 700 }}>{fmt(emp.verified_amount)}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ flex: 1, height: 7, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden', minWidth: 60 }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: '#16a34a', borderRadius: 99 }} />
                          </div>
                          <span style={{ fontSize: 12, fontWeight: 700 }}>{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : tab === 'platforms' ? (
          <div className="acc-card">
            <table className="acc-table">
              <thead>
                <tr>
                  <th>Platform / Wallet</th>
                  <th>Branch</th>
                  <th>Total Txns</th>
                  <th>Total Amount</th>
                  <th>Verified</th>
                  <th>Pending</th>
                  <th>Rejected</th>
                  <th>Verified Fund</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [1, 2, 3, 4].map(i => (
                    <tr key={i}><td colSpan={8} style={{ padding: '10px 14px' }}><div className="acc-skeleton acc-skeleton-row" /></td></tr>
                  ))
                ) : platformReports.length === 0 ? (
                  <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No platform data found.</td></tr>
                ) : platformReports.map((p, i) => (
                  <tr key={`${p.platform}-${p.branch}-${i}`} style={{ cursor: 'pointer' }} onClick={() => {
                    setFilterPlatform(p.platform || '')
                    setFilterEmployee('')
                    setFilterBranch(p.branch || 'all')
                    setTab('transactions')
                  }}>
                    <td style={{ fontWeight: 700 }}>{p.platform}</td>
                    <td>{p.branch}</td>
                    <td style={{ fontWeight: 600 }}>{p.total_txns}</td>
                    <td style={{ fontWeight: 600 }}>{fmt(p.total_amount)}</td>
                    <td style={{ color: '#16a34a', fontWeight: 700 }}>{p.verified_count}</td>
                    <td style={{ color: '#d97706', fontWeight: 700 }}>{p.pending_count}</td>
                    <td style={{ color: '#dc2626', fontWeight: 700 }}>{p.missed_count}</td>
                    <td style={{ fontWeight: 700 }}>{fmt(p.verified_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === 'platform_employee' ? (
          <div className="acc-card">
            <table className="acc-table">
              <thead>
                <tr>
                  <th>Platform</th>
                  <th>Employee</th>
                  <th>Branch</th>
                  <th>Total Txns</th>
                  <th>Verified</th>
                  <th>Rejected</th>
                  <th>Pending</th>
                  <th>Verified Fund</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const map = new Map()
                  transactions.forEach(t => {
                    const plat = t.platform || t.payment_mode || 'Other'
                    const emp = t.employee_name || 'Unknown'
                    const br = t.branch || '-'
                    const key = `${plat}__${emp}__${br}`
                    if (!map.has(key)) {
                      map.set(key, { plat, emp, br, total: 0, verified: 0, missed: 0, pending: 0, verifiedAmt: 0 })
                    }
                    const row = map.get(key)
                    row.total += 1
                    const st = t.verification_status || 'pending'
                    if (st === 'verified') { row.verified += 1; row.verifiedAmt += Number(t.amount || 0) }
                    else if (st === 'missed') row.missed += 1
                    else row.pending += 1
                  })
                  const list = Array.from(map.values())
                  if (list.length === 0) {
                    return <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No transactions found for selected dates.</td></tr>
                  }
                  return list.map((r, i) => (
                    <tr key={i} style={{ cursor: 'pointer' }} onClick={() => {
                      setFilterPlatform(r.plat)
                      setFilterEmployee(r.emp)
                      setFilterBranch(r.br)
                      setTab('transactions')
                    }}>
                      <td style={{ fontWeight: 700 }}>{r.plat}</td>
                      <td style={{ fontWeight: 600 }}>{r.emp}</td>
                      <td>{r.br}</td>
                      <td style={{ fontWeight: 600 }}>{r.total}</td>
                      <td style={{ color: '#16a34a', fontWeight: 700 }}>{r.verified}</td>
                      <td style={{ color: '#dc2626', fontWeight: 700 }}>{r.missed}</td>
                      <td style={{ color: '#d97706', fontWeight: 700 }}>{r.pending}</td>
                      <td style={{ fontWeight: 700 }}>{fmt(r.verifiedAmt)}</td>
                    </tr>
                  ))
                })()}
              </tbody>
            </table>
          </div>
        ) : tab === 'transactions' ? (
          <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            <select value={filterBranch} onChange={e => setFilterBranch(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff' }}>
              <option value="all">All Branches</option>
              {branches.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff' }}>
              <option value="all">All Statuses</option>
              <option value="verified">Approved</option>
              <option value="missed">Rejected</option>
              <option value="pending">Pending</option>
            </select>
            <input type="text" placeholder="Search customer, service, ID..." value={filterSearch}
              onChange={e => setFilterSearch(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', minWidth: 220 }} />
          </div>
          <div className="acc-card">
            <table className="acc-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Date</th>
                  <th>Branch</th>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Reason / Notes</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [1, 2, 3, 4].map(i => (
                    <tr key={i}><td colSpan={8} style={{ padding: '10px 14px' }}><div className="acc-skeleton acc-skeleton-row" /></td></tr>
                  ))
                ) : transactions.length === 0 ? (
                  <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No transactions found.</td></tr>
                ) : transactions.filter(tx => {
                  const st = tx.verification_status || 'pending'
                  if (filterBranch !== 'all' && tx.branch !== filterBranch) return false
                  if (filterStatus !== 'all' && st !== filterStatus) return false
                  if (filterEmployee && tx.employee_name !== filterEmployee) return false
                  if (filterPlatform && (tx.platform || tx.payment_mode || 'Other') !== filterPlatform) return false
                  if (filterSearch.trim()) {
                    const q = filterSearch.trim().toLowerCase()
                    if (!String(tx.id).includes(q) && !(tx.customer_name || '').toLowerCase().includes(q) && !(tx.service_type || '').toLowerCase().includes(q)) return false
                  }
                  return true
                }).map(tx => {
                  const st = tx.verification_status || 'pending'
                  const label = st === 'verified' ? 'Approved' : st === 'missed' ? 'Rejected' : 'Pending'
                  return (
                    <tr key={tx.id} style={{ cursor: 'pointer' }}
                      onClick={() => navigate(st === 'verified' ? '/accountant/verified' : st === 'missed' ? '/accountant/missed' : '/accountant/pending')}>
                      <td style={{ fontWeight: 600 }}>#{tx.id}</td>
                      <td>{new Date(tx.created_at).toLocaleDateString('en-IN')}</td>
                      <td>{tx.branch}</td>
                      <td style={{ fontWeight: 600 }}>{tx.customer_name}</td>
                      <td>{tx.service_type}</td>
                      <td style={{ fontWeight: 700 }}>{fmt(tx.amount)}</td>
                      <td>
                        <span style={{
                          padding: '4px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600,
                          background: st === 'verified' ? '#dcfce7' : st === 'missed' ? '#fee2e2' : '#fef3c7',
                          color: st === 'verified' ? '#166534' : st === 'missed' ? '#991b1b' : '#92400e'
                        }}>{label}</span>
                      </td>
                      <td>{tx.verification_notes || '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          </>
        ) : (
        <div className="acc-card">
          <table className="acc-table">
            <thead>
              <tr style={{ background: '#f8fafc', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: 12 }}>Date</th>
                <th style={{ padding: 12 }}>Branch</th>
                <th style={{ padding: 12 }}>Total Txns</th>
                <th style={{ padding: 12 }}>Verified</th>
                <th style={{ padding: 12 }}>Missed</th>
                <th style={{ padding: 12 }}>Pending</th>
                <th style={{ padding: 12 }}>Verified Fund</th>
                <th style={{ padding: 12 }}>Opening / Closing</th>
                <th style={{ padding: 12 }}>Notes</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1, 2, 3, 4].map(i => (
                  <tr key={i}><td colSpan={9} style={{ padding: '10px 14px' }}><div className="acc-skeleton acc-skeleton-row" /></td></tr>
                ))
              ) : reports.length === 0 ? (
                <tr><td colSpan={9} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No daily reports submitted yet.</td></tr>
              ) : reports.map(r => (
                <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: 12 }}>{String(r.report_date).slice(0, 10)}</td>
                  <td style={{ padding: 12, fontWeight: 600 }}>{r.branch}</td>
                  <td style={{ padding: 12 }}>{r.total_transactions}</td>
                  <td style={{ padding: 12, color: '#16a34a', fontWeight: 600 }}>{r.verified_count}</td>
                  <td style={{ padding: 12, color: '#dc2626', fontWeight: 600 }}>{r.missed_count}</td>
                  <td style={{ padding: 12, color: '#d97706' }}>{r.pending_count}</td>
                  <td style={{ padding: 12, fontWeight: 700 }}>{fmt(r.verified_amount)}</td>
                  <td style={{ padding: 12 }}>{fmt(r.opening_balance)} / {fmt(r.closing_balance)}</td>
                  <td style={{ padding: 12 }}>{r.notes || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </main>
    </div>
  )
}
