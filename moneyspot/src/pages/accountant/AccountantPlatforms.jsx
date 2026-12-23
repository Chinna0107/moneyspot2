import { useState } from 'react'
import { MdCreditCard } from 'react-icons/md'
import AccountantSidebar from '../../components/accountant/AccountantSidebar'
import { getUserByRole } from '../../utils/tokenUtils'
import { exportToExcel, exportToPDF } from '../../utils/exportUtils'
import { useAccountantFetch } from '../../hooks/useAccountant'
import './Accountant.css'

export default function AccountantPlatforms() {
  const now = new Date()
  const today = now.toISOString().split('T')[0]
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`

  const [period, setPeriod] = useState('month')
  const [fromDate, setFromDate] = useState(monthStart)
  const [toDate, setToDate] = useState(today)
  const [branch, setBranch] = useState('all')
  const [search, setSearch] = useState('')

  const user = getUserByRole('accountant')
  const branches = Array.isArray(user?.assigned_branches) ? user.assigned_branches : []

  const qs = new URLSearchParams()
  if (branch !== 'all') qs.set('branch', branch)
  if (fromDate) qs.set('from', fromDate)
  if (toDate) qs.set('to', toDate)
  const query = qs.toString() ? `?${qs.toString()}` : ''

  const { data, loading } = useAccountantFetch(`/accountant/platform-reports${query}`)
  const rows = (Array.isArray(data) ? data : []).filter(r =>
    !search.trim() ||
    (r.platform || '').toLowerCase().includes(search.trim().toLowerCase()) ||
    (r.branch || '').toLowerCase().includes(search.trim().toLowerCase())
  )

  const handlePeriod = (p) => {
    setPeriod(p)
    if (p === 'today') { setFromDate(today); setToDate(today) }
    else if (p === 'month') { setFromDate(monthStart); setToDate(today) }
    else if (p === 'all') { setFromDate(''); setToDate('') }
  }

  const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`
  const totalTxns = rows.reduce((s, r) => s + Number(r.total_txns || 0), 0)
  const totalAmt = rows.reduce((s, r) => s + Number(r.total_amount || 0), 0)
  const totalVerAmt = rows.reduce((s, r) => s + Number(r.verified_amount || 0), 0)

  return (
    <div className="acc-shell">
      <AccountantSidebar />
      <main className="sa-main acc-main">
        <div className="acc-header">
          <div>
            <h1 className="acc-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <MdCreditCard size={28} color="#9d174d" /> Platform-wise Performance
            </h1>
            <p className="acc-subtitle">Transaction volume and verification status per platform across your assigned branches</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => exportToExcel(
              'platform-wise-performance',
              ['Platform Name', 'Branch', 'Transactions', 'Amount', 'Verified', 'Pending', 'Rejected', 'Verified Fund'],
              rows.map(r => [r.platform, r.branch, r.total_txns, r.total_amount, r.verified_count, r.pending_count, r.missed_count, r.verified_amount])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #16a34a', background: '#f0fdf4', color: '#166534', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export Excel
            </button>
            <button type="button" onClick={() => exportToPDF(
              'Platform-wise Performance',
              ['Platform Name', 'Branch', 'Transactions', 'Amount', 'Verified', 'Pending', 'Rejected', 'Verified Fund'],
              rows.map(r => [r.platform, r.branch, r.total_txns, fmt(r.total_amount), r.verified_count, r.pending_count, r.missed_count, fmt(r.verified_amount)])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #dc2626', background: '#fef2f2', color: '#991b1b', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export PDF
            </button>
          </div>
        </div>

        <div className="acc-stats-grid" style={{ marginBottom: 18 }}>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Active Platforms</div>
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{rows.length}</div>
          </div>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Total Transactions</div>
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{totalTxns.toLocaleString('en-IN')}</div>
          </div>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Total Volume</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#2563eb', marginTop: 4 }}>{fmt(totalAmt)}</div>
          </div>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Verified Fund</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#16a34a', marginTop: 4 }}>{fmt(totalVerAmt)}</div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          {['today', 'month', 'all'].map(p => (
            <button key={p} type="button" onClick={() => handlePeriod(p)}
              className={period === p ? 'acc-btn-primary' : ''}
              style={period !== p ? { padding: '8px 14px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer', fontSize: 13 } : { padding: '8px 14px', fontSize: 13 }}>
              {p === 'today' ? 'Today' : p === 'month' ? 'This Month' : 'All Time'}
            </button>
          ))}
          <select value={branch} onChange={e => setBranch(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff' }}>
            <option value="all">All Assigned Branches</option>
            {branches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
          <input type="text" placeholder="Search platform or branch..." value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', minWidth: 220 }} />
        </div>

        <div className="acc-card">
          <table className="acc-table">
            <thead>
              <tr>
                <th>Platform Name</th>
                <th>Branch</th>
                <th>Transactions</th>
                <th>Amount</th>
                <th>Verified</th>
                <th>Pending</th>
                <th>Rejected</th>
                <th>Verified Fund</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1, 2, 3, 4, 5].map(i => (
                  <tr key={i}><td colSpan={8} style={{ padding: '10px 14px' }}><div className="acc-skeleton acc-skeleton-row" /></td></tr>
                ))
              ) : rows.length === 0 ? (
                <tr><td colSpan={8} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>No platform transactions found for this period.</td></tr>
              ) : rows.map((r, i) => (
                <tr key={`${r.platform}-${r.branch}-${i}`}>
                  <td style={{ fontWeight: 700 }}>{r.platform}</td>
                  <td>
                    <span style={{ background: '#eff6ff', color: '#1d4ed8', padding: '3px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600 }}>
                      {r.branch}
                    </span>
                  </td>
                  <td style={{ fontWeight: 700 }}>{Number(r.total_txns || 0).toLocaleString('en-IN')}</td>
                  <td style={{ fontWeight: 700 }}>{fmt(r.total_amount)}</td>
                  <td style={{ color: '#16a34a', fontWeight: 700 }}>{r.verified_count}</td>
                  <td style={{ color: '#d97706', fontWeight: 700 }}>{r.pending_count}</td>
                  <td style={{ color: '#dc2626', fontWeight: 700 }}>{r.missed_count}</td>
                  <td style={{ fontWeight: 800, color: '#16a34a' }}>{fmt(r.verified_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  )
}
