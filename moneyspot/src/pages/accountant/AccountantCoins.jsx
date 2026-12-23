import { useState, useEffect } from 'react'
import { MdMonetizationOn, MdRedeem } from 'react-icons/md'
import AccountantSidebar from '../../components/accountant/AccountantSidebar'
import config from '../../config'
import { getCurrentToken } from '../../utils/tokenUtils'
import './Accountant.css'

export default function AccountantCoins() {
  const [coins, setCoins] = useState(0)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [redeemAmount, setRedeemAmount] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const loadCoins = async () => {
    setLoading(true)
    try {
      const [meRes, histRes] = await Promise.all([
        fetch(`${config.API_URL}/auth/me`, { headers: { Authorization: `Bearer ${getCurrentToken()}` } }),
        fetch(`${config.API_URL}/master/coins/history`, { headers: { Authorization: `Bearer ${getCurrentToken()}` } })
      ])
      if (meRes.ok) {
        const me = await meRes.json()
        setCoins(me.coins || 0)
      }
      if (histRes.ok) {
        const d = await histRes.json()
        setHistory(Array.isArray(d) ? d : (d?.history || d?.transactions || []))
      }
    } catch (_) {}
    finally { setLoading(false) }
  }

  useEffect(() => { loadCoins() }, [])

  const handleRedeem = async (e) => {
    e.preventDefault()
    setMsg(''); setErr('')
    setSubmitting(true)
    try {
      const res = await fetch(`${config.API_URL}/master/coins/redeem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentToken()}` },
        body: JSON.stringify({ coins: Number(redeemAmount) })
      })
      const data = await res.json()
      if (!res.ok) setErr(data.error || 'Redeem failed')
      else {
        setMsg('Redeem request submitted successfully')
        setRedeemAmount('')
        loadCoins()
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="acc-shell">
      <AccountantSidebar />
      <main className="sa-main acc-main">
        <div className="acc-header">
          <div>
            <h1 className="acc-title">MS Coins</h1>
            <p className="acc-subtitle">View your earned MS Coins balance, redeem rewards, and track history</p>
          </div>
        </div>

        <div style={{
          background: 'linear-gradient(135deg, #1a1033 0%, #3b1d60 55%, #9d174d 100%)',
          color: '#fff', padding: '26px 30px', borderRadius: 16, marginBottom: 22,
          boxShadow: '0 12px 32px rgba(26, 16, 51, 0.25)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 18
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{
              width: 58, height: 58, borderRadius: '50%',
              background: 'rgba(255, 255, 255, 0.14)', border: '1px solid rgba(255,255,255,0.25)',
              color: '#fde047', display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <MdMonetizationOn size={32} />
            </div>
            <div>
              <div style={{ fontSize: 13, color: '#e2e8f0', fontWeight: 500 }}>
                MoneySpot Coins Balance
              </div>
              <div style={{ fontSize: 36, fontWeight: 800, color: '#facc15', lineHeight: 1.1 }}>
                {Number(coins || 0).toLocaleString('en-IN')}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Verification coins: 10 per verified transaction · 10 Coins = ₹1
              </div>
            </div>
          </div>

          <form onSubmit={handleRedeem} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <input type="number" min="10" step="10" placeholder="Coins to redeem" value={redeemAmount}
                onChange={e => setRedeemAmount(e.target.value)} required
                style={{
                  padding: '10px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.25)',
                  background: 'rgba(255,255,255,0.12)', color: '#fff', outline: 'none', minWidth: 160
                }} />
              {redeemAmount > 0 && (
                <span style={{ fontSize: 11, color: '#a7f3d0' }}>
                  Value: ₹{(Number(redeemAmount) / 10).toFixed(2)}
                </span>
              )}
            </div>
            <button type="submit" disabled={submitting} style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '10px 18px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.35)',
              background: 'rgba(255,255,255,0.14)', color: '#fff', fontWeight: 600,
              opacity: submitting ? 0.65 : 1, cursor: submitting ? 'not-allowed' : 'pointer'
            }}>
              <MdRedeem size={18} /> {submitting ? 'Redeeming...' : 'Redeem Coins'}
            </button>
          </form>
        </div>

        {msg && <div style={{ background: '#dcfce7', color: '#166534', padding: '10px 14px', borderRadius: 10, marginBottom: 14, fontWeight: 600 }}>{msg}</div>}
        {err && <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: 10, marginBottom: 14, fontWeight: 600 }}>{err}</div>}

        <div className="acc-card">
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #e2e8f0' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Coin History</h3>
          </div>
          <table className="acc-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Reason / Description</th>
                <th>Coins</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [1, 2, 3].map(i => (
                  <tr key={i}><td colSpan={3} style={{ padding: '10px 14px' }}><div className="acc-skeleton acc-skeleton-row" /></td></tr>
                ))
              ) : history.length === 0 ? (
                <tr><td colSpan={3} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>No coin history yet. Verify transactions to earn 10 MS Coins each!</td></tr>
              ) : history.map((h, i) => (
                <tr key={h.id || i}>
                  <td>
                    <div>{h.created_at ? new Date(h.created_at).toLocaleDateString('en-IN') : '-'}</div>
                    {h.created_at && (
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        {new Date(h.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}
                      </div>
                    )}
                  </td>
                  <td style={{ fontWeight: 500 }}>{h.remarks || h.reason || h.description || '-'}</td>
                  <td>
                    <span style={{
                      background: h.type === 'redeem' ? '#fee2e2' : '#fef9c3',
                      color: h.type === 'redeem' ? '#991b1b' : '#854d0e',
                      padding: '4px 10px', borderRadius: 12, fontWeight: 700, fontSize: 13
                    }}>
                      {h.type === 'redeem' ? '-' : '+'}{h.coins || h.amount}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  )
}
