import { useState, useEffect } from 'react'
import AccountantSidebar from '../../components/accountant/AccountantSidebar'
import config from '../../config'
import { getCurrentToken, getUserByRole } from '../../utils/tokenUtils'
import { exportToExcel, exportToPDF } from '../../utils/exportUtils'
import './Accountant.css'

export default function AccountantBalances() {
  const [balances, setBalances] = useState([])
  const [wallets, setWallets] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const user = getUserByRole('accountant')
  const branches = Array.isArray(user?.assigned_branches) ? user.assigned_branches : []

  const [form, setForm] = useState({
    branch: branches[0] || '',
    date: new Date().toISOString().split('T')[0],
    opening_balance: '',
    total_inflow: '',
    total_outflow: '',
    closing_balance: ''
  })

  const fetchBalances = async () => {
    setLoading(true)
    try {
      const headers = { Authorization: `Bearer ${getCurrentToken()}` }
      const [balRes, walRes] = await Promise.all([
        fetch(`${config.API_URL}/accountant/balances`, { headers }),
        fetch(`${config.API_URL}/accountant/wallets`, { headers })
      ])
      if (balRes.ok) setBalances(await balRes.json())
      if (walRes.ok) setWallets(await walRes.json())
    } catch (_) {}
    finally { setLoading(false) }
  }

  useEffect(() => { fetchBalances() }, [])

  useEffect(() => {
    if (!form.branch || balances.length === 0) return
    const latest = balances.find(b => b.branch === form.branch)
    if (latest && form.opening_balance === '') {
      const op = String(latest.closing_balance || 0)
      setForm(prev => ({
        ...prev,
        opening_balance: op,
        closing_balance: String(Number(op) + Number(prev.total_inflow || 0) - Number(prev.total_outflow || 0))
      }))
    }
  }, [form.branch, balances])

  const updateNum = (field, val) => {
    setForm(prev => {
      const next = { ...prev, [field]: val }
      const op = Number(next.opening_balance || 0)
      const inf = Number(next.total_inflow || 0)
      const out = Number(next.total_outflow || 0)
      if (field !== 'closing_balance') {
        next.closing_balance = String(op + inf - out)
      }
      return next
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setMsg('')
    setErr('')
    setSubmitting(true)
    try {
      const res = await fetch(`${config.API_URL}/accountant/balances`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getCurrentToken()}`
        },
        body: JSON.stringify(form)
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to save balance')
      setMsg('Opening & Closing balance saved successfully')
      fetchBalances()
    } catch (error) {
      setErr(error.message)
    } finally {
      setSubmitting(false)
    }
  }

  const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`

  const totalOpening = balances.reduce((s, b) => s + Number(b.opening_balance || 0), 0)
  const totalInflow = balances.reduce((s, b) => s + Number(b.total_inflow || 0), 0)
  const totalOutflow = balances.reduce((s, b) => s + Number(b.total_outflow || 0), 0)
  const totalClosing = balances.reduce((s, b) => s + Number(b.closing_balance || 0), 0)

  return (
    <div className="acc-shell">
      <AccountantSidebar />
      <main className="sa-main acc-main">
        <div className="acc-header">
          <div>
            <h1 className="acc-title">Opening &amp; Closing Balances</h1>
            <p className="acc-subtitle">Track daily opening, inflow, outflow, and closing balances across your assigned branches</p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => exportToExcel(
              'accountant-balances',
              ['Date', 'Branch', 'Opening', 'Inflow', 'Outflow', 'Closing', 'Updated By'],
              balances.map(b => [String(b.date).slice(0, 10), b.branch, b.opening_balance, b.total_inflow, b.total_outflow, b.closing_balance, b.closed_by_name || '-'])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #16a34a', background: '#f0fdf4', color: '#166534', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export Excel
            </button>
            <button type="button" onClick={() => exportToPDF(
              'Opening & Closing Balances',
              ['Date', 'Branch', 'Opening', 'Inflow', 'Outflow', 'Closing', 'Updated By'],
              balances.map(b => [String(b.date).slice(0, 10), b.branch, fmt(b.opening_balance), fmt(b.total_inflow), fmt(b.total_outflow), fmt(b.closing_balance), b.closed_by_name || '-'])
            )} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #dc2626', background: '#fef2f2', color: '#991b1b', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>
              Export PDF
            </button>
          </div>
        </div>

        <div className="acc-stats-grid">
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Total Opening (Listed)</div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{fmt(totalOpening)}</div>
          </div>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Total Inflow</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#16a34a', marginTop: 4 }}>{fmt(totalInflow)}</div>
          </div>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Total Outflow</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#dc2626', marginTop: 4 }}>{fmt(totalOutflow)}</div>
          </div>
          <div className="acc-stat-card">
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Total Closing</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#2563eb', marginTop: 4 }}>{fmt(totalClosing)}</div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(300px, 1fr)', gap: 20, alignItems: 'start', marginBottom: 22 }}>
          <div style={{ maxHeight: '70vh', overflowY: 'auto', paddingRight: 4 }}>
            {wallets.length > 0 && Object.entries(
          wallets.reduce((acc, w) => {
            const br = w.branch || 'Other'
            if (!acc[br]) acc[br] = []
            acc[br].push(w)
            return acc
          }, {})
        ).map(([branchName, list]) => {
          const branchTotal = list.reduce((s, w) => s + Number(w.balance || 0), 0)
          return (
            <div key={branchName} className="acc-card" style={{ marginBottom: 22 }}>
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '14px 18px', borderBottom: '1px solid #e2e8f0', background: '#fff'
              }}>
                <div style={{ fontWeight: 700, fontSize: 16, color: '#0f172a' }}>{branchName}</div>
                <div style={{ fontWeight: 700, fontSize: 14, color: branchTotal < 0 ? '#dc2626' : '#16a34a' }}>
                  Total: {fmt(branchTotal)}
                </div>
              </div>
              <table className="acc-table">
                <thead>
                  <tr>
                    <th>Wallet</th>
                    <th>Type</th>
                    <th>Balance</th>
                    <th>Today In</th>
                    <th>Today Out</th>
                    <th>Month In</th>
                    <th>Month Out</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map(w => {
                    const bal = Number(w.balance || 0)
                    return (
                      <tr key={w.id}>
                        <td style={{ fontWeight: 600 }}>{w.name || w.wallet_name || w.platform}</td>
                        <td>
                          <span style={{
                            background: '#f1f5f9', color: '#475569', padding: '3px 10px',
                            borderRadius: 12, fontSize: 12, fontWeight: 600
                          }}>{w.type || w.wallet_type || 'platform'}</span>
                        </td>
                        <td style={{ fontWeight: 700, color: bal < 0 ? '#dc2626' : bal > 0 ? '#16a34a' : '#dc2626' }}>
                          {fmt(bal)}
                        </td>
                        <td style={{ color: '#16a34a', fontWeight: 600 }}>{fmt(w.today_in)}</td>
                        <td style={{ color: '#dc2626', fontWeight: 600 }}>{fmt(w.today_out)}</td>
                        <td style={{ color: '#16a34a', fontWeight: 600 }}>{fmt(w.month_in)}</td>
                        <td style={{ color: '#dc2626', fontWeight: 600 }}>{fmt(w.month_out)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        })}
          </div>

          <form onSubmit={handleSubmit} className="acc-card" style={{
            padding: 20, display: 'grid', gridTemplateColumns: '1fr', gap: 12,
            position: 'sticky', top: 20
          }}>
            <h3 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 700 }}>Record Opening &amp; Closing</h3>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Branch</label>
            <select required value={form.branch} onChange={e => setForm({ ...form, branch: e.target.value })}
              style={{ width: '100%', padding: 9, borderRadius: 8, border: '1px solid #cbd5e1' }}>
              <option value="">Select Branch</option>
              {branches.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Date</label>
            <input type="date" required value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}
              style={{ width: '100%', padding: 9, borderRadius: 8, border: '1px solid #cbd5e1' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Opening Balance</label>
            <input type="number" step="0.01" required value={form.opening_balance} onChange={e => updateNum('opening_balance', e.target.value)}
              style={{ width: '100%', padding: 9, borderRadius: 8, border: '1px solid #cbd5e1' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Inflow</label>
            <input type="number" step="0.01" value={form.total_inflow} onChange={e => updateNum('total_inflow', e.target.value)}
              style={{ width: '100%', padding: 9, borderRadius: 8, border: '1px solid #cbd5e1' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Outflow</label>
            <input type="number" step="0.01" value={form.total_outflow} onChange={e => updateNum('total_outflow', e.target.value)}
              style={{ width: '100%', padding: 9, borderRadius: 8, border: '1px solid #cbd5e1' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Closing Balance</label>
            <input type="number" step="0.01" required value={form.closing_balance} onChange={e => updateNum('closing_balance', e.target.value)}
              style={{ width: '100%', padding: 9, borderRadius: 8, border: '1px solid #cbd5e1' }} />
          </div>
          {(() => {
            const actualWalletTotal = wallets
              .filter(w => w.branch === form.branch)
              .reduce((s, w) => s + Number(w.balance || 0), 0)
            const expectedClosing = Number(form.closing_balance || 0)
            const diff = actualWalletTotal - expectedClosing
            const isBalanced = Math.abs(diff) < 1
            return (
              <div style={{
                background: isBalanced ? '#f0fdf4' : diff < 0 ? '#fef2f2' : '#fffbeb',
                border: `1px solid ${isBalanced ? '#bbf7d0' : diff < 0 ? '#fecaca' : '#fde68a'}`,
                borderRadius: 10, padding: 12, fontSize: 12
              }}>
                <div style={{ fontWeight: 700, marginBottom: 4, color: '#0f172a' }}>Reconciliation Check ({form.branch || 'Branch'})</div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Actual Wallet Total:</span>
                  <strong>{fmt(actualWalletTotal)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Expected Closing:</span>
                  <strong>{fmt(expectedClosing)}</strong>
                </div>
                <div style={{
                  display: 'flex', justifyContent: 'space-between', marginTop: 4, paddingTop: 4,
                  borderTop: '1px solid rgba(0,0,0,0.08)', fontWeight: 800,
                  color: isBalanced ? '#16a34a' : diff < 0 ? '#dc2626' : '#d97706'
                }}>
                  <span>{isBalanced ? 'Balanced' : diff < 0 ? 'Shortage' : 'Excess'}:</span>
                  <span>{fmt(diff)}</span>
                </div>
              </div>
            )
          })()}
          <button type="submit" disabled={submitting} className="acc-btn-primary" style={{
            opacity: submitting ? 0.65 : 1, cursor: submitting ? 'not-allowed' : 'pointer'
          }}>
            {submitting ? 'Saving...' : 'Save Balance'}
          </button>
          </form>
        </div>

        {msg && <div style={{ background: '#dcfce7', color: '#166534', padding: '10px 14px', borderRadius: 10, marginBottom: 16, fontWeight: 600 }}>{msg}</div>}
        {err && <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: 10, marginBottom: 16, fontWeight: 600 }}>{err}</div>}

        <div className="acc-card">
          <table className="acc-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Branch</th>
                <th>Opening</th>
                <th>Inflow</th>
                <th>Outflow</th>
                <th>Closing</th>
                <th>Updated By</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1, 2, 3, 4].map(i => (
                  <tr key={i}><td colSpan={7} style={{ padding: '10px 14px' }}><div className="acc-skeleton acc-skeleton-row" /></td></tr>
                ))
              ) : balances.length === 0 ? (
                <tr><td colSpan={7} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>No balance records found.</td></tr>
              ) : balances.map(b => (
                <tr key={b.id}>
                  <td>{String(b.date).slice(0, 10)}</td>
                  <td style={{ fontWeight: 600 }}>{b.branch}</td>
                  <td>{fmt(b.opening_balance)}</td>
                  <td style={{ color: '#16a34a', fontWeight: 600 }}>{fmt(b.total_inflow)}</td>
                  <td style={{ color: '#dc2626', fontWeight: 600 }}>{fmt(b.total_outflow)}</td>
                  <td style={{ fontWeight: 700 }}>{fmt(b.closing_balance)}</td>
                  <td>{b.closed_by_name || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  )
}
