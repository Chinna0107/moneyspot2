import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  MdPendingActions, MdCheckCircle, MdCancel, MdAccountBalanceWallet,
  MdMonetizationOn, MdLogin, MdLogout, MdAssessment, MdFreeBreakfast, MdPlayArrow
} from 'react-icons/md'
import AccountantSidebar from '../../components/accountant/AccountantSidebar'
import config from '../../config'
import { getCurrentToken, getUserByRole } from '../../utils/tokenUtils'
import { useAccountantFetch } from '../../hooks/useAccountant'
import './Accountant.css'
import '../dashboard.css'

export default function AccountantDashboard() {
  const { data, loading, refetch: refetchDash } = useAccountantFetch('/accountant/dashboard')
  const { data: meData } = useAccountantFetch('/auth/me')
  const { data: att, refetch: refetchAtt } = useAccountantFetch('/accountant/attendance/today')
  const coins = meData?.coins || 0
  const [attLoading, setAttLoading] = useState(false)
  const [attMsg, setAttMsg] = useState('')
  const user = getUserByRole('accountant')
  const navigate = useNavigate()

  const loadDashboard = useCallback(() => {
    refetchDash()
    refetchAtt()
  }, [refetchDash, refetchAtt])

  const handleAttendance = async (type) => {
    setAttLoading(true); setAttMsg('')
    try {
      const r = await fetch(`${config.API_URL}/accountant/attendance/mark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentToken()}` },
        body: JSON.stringify({ type })
      })
      const d = await r.json()
      setAttMsg(r.ok ? d.message : (d.error || 'Failed'))
      if (r.ok) loadDashboard()
    } catch (_) {}
    finally { setAttLoading(false) }
  }

  const s = data?.stats || {}
  const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening'
  const branches = data?.assigned_branches || user?.assigned_branches || []

  return (
    <div className="ed-page">
      <AccountantSidebar />
      <main className="sa-main ed-content">
        <div className="ed-hero">
          <div className="ed-hero-bg" />
          <div className="ed-hero-orb ed-orb1" />
          <div className="ed-hero-orb ed-orb2" />
          <div className="ed-hero-inner">
            <div>
              <div className="ed-greeting">{greeting}</div>
              <h1 className="ed-hero-name">{user?.name || 'Accountant'}</h1>
              <div className="ed-hero-meta" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {branches.length > 0 ? branches.map(b => (
                  <span key={b} className="ed-branch-pill">{b}</span>
                )) : <span className="ed-branch-pill">All Branches</span>}
              </div>
            </div>
            <div className="ed-hero-actions" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {/* 4 attendance buttons */}
              <button className="acc-btn-primary" disabled={attLoading || !!att?.check_in}
                onClick={() => handleAttendance('check_in')}
                style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: !!att?.check_in ? 0.5 : 1 }}>
                <MdLogin size={16} /> {att?.check_in ? `In ${att.check_in}` : 'Check In'}
              </button>
              <button className="acc-btn-primary" disabled={attLoading || !att?.check_in || !!att?.lunch_start || !!att?.check_out}
                onClick={() => handleAttendance('lunch_start')}
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'linear-gradient(135deg, #d97706, #f59e0b)', opacity: (!att?.check_in || !!att?.lunch_start || !!att?.check_out) ? 0.5 : 1 }}>
                <MdFreeBreakfast size={16} /> {att?.lunch_start ? `Lunch ${att.lunch_start}` : 'Lunch'}
              </button>
              <button className="acc-btn-primary" disabled={attLoading || !att?.lunch_start || !!att?.lunch_end || !!att?.check_out}
                onClick={() => handleAttendance('lunch_end')}
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'linear-gradient(135deg, #7c3aed, #8b5cf6)', opacity: (!att?.lunch_start || !!att?.lunch_end || !!att?.check_out) ? 0.5 : 1 }}>
                <MdPlayArrow size={16} /> {att?.lunch_end ? `Back ${att.lunch_end}` : 'Resume'}
              </button>
              <button className="acc-btn-primary" disabled={attLoading || !att?.check_in || !!att?.check_out || (!!att?.lunch_start && !att?.lunch_end)}
                onClick={() => handleAttendance('check_out')}
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'linear-gradient(135deg, #ef4444, #dc2626)', opacity: (!att?.check_in || !!att?.check_out || (!!att?.lunch_start && !att?.lunch_end)) ? 0.5 : 1 }}>
                <MdLogout size={16} /> {att?.check_out ? `Out ${att.check_out}` : 'Check Out'}
              </button>

              <button onClick={() => navigate('/accountant/pending')} className="acc-btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.14)', boxShadow: 'none' }}>
                <MdPendingActions size={16} /> Verify
              </button>
              <button onClick={() => navigate('/accountant/reports')} className="acc-btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(255,255,255,0.14)', boxShadow: 'none' }}>
                <MdAssessment size={16} /> Report
              </button>
            </div>
            {attMsg && (
              <div style={{ marginTop: 10, fontSize: 13, fontWeight: 600, color: attMsg.includes('error') || attMsg.includes('already') || attMsg.includes('Please') ? '#fca5a5' : '#a7f3d0' }}>
                {attMsg}
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <>
            <div className="acc-stats-grid">
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className="acc-skeleton acc-skeleton-card" />
              ))}
            </div>
            <div className="acc-card" style={{ padding: 20 }}>
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="acc-skeleton acc-skeleton-row" />
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="acc-stats-grid">
              <div className="ed-stat" style={{ '--color': '#f59e0b' }}>
                <div className="ed-stat-glow" />
                <div className="ed-stat-icon"><MdPendingActions size={24} /></div>
                <div className="ed-stat-label">Pending Verifications</div>
                <div className="ed-stat-value-row">
                  <div className="ed-stat-value">{s.pending_count || 0}</div>
                </div>
                <div className="ed-stat-sub">{fmt(s.pending_amount)}</div>
              </div>

              <div className="ed-stat" style={{ '--color': '#10b981' }}>
                <div className="ed-stat-glow" />
                <div className="ed-stat-icon"><MdCheckCircle size={24} /></div>
                <div className="ed-stat-label">Verified Transactions</div>
                <div className="ed-stat-value-row">
                  <div className="ed-stat-value">{s.verified_count || 0}</div>
                </div>
                <div className="ed-stat-sub">{fmt(s.verified_amount)}</div>
              </div>

              <div className="ed-stat" style={{ '--color': '#ef4444' }}>
                <div className="ed-stat-glow" />
                <div className="ed-stat-icon"><MdCancel size={24} /></div>
                <div className="ed-stat-label">Missed Transactions</div>
                <div className="ed-stat-value-row">
                  <div className="ed-stat-value">{s.missed_count || 0}</div>
                </div>
                <div className="ed-stat-sub">{fmt(s.missed_amount)}</div>
              </div>

              <div className="ed-stat" style={{ '--color': '#3b82f6' }}>
                <div className="ed-stat-glow" />
                <div className="ed-stat-icon"><MdAccountBalanceWallet size={24} /></div>
                <div className="ed-stat-label">Today&apos;s Verified Fund</div>
                <div className="ed-stat-value-row">
                  <div className="ed-stat-value">{fmt(s.today_verified_amount)}</div>
                </div>
                <div className="ed-stat-sub">{s.today_verified || 0} / {s.today_total || 0} txns today</div>
              </div>

              <div className="ed-stat" style={{ '--color': '#eab308', cursor: 'pointer' }} onClick={() => navigate('/accountant/coins')}>
                <div className="ed-stat-glow" />
                <div className="ed-stat-icon"><MdMonetizationOn size={24} /></div>
                <div className="ed-stat-label">MS Coins</div>
                <div className="ed-stat-value-row">
                  <div className="ed-stat-value">{coins}</div>
                </div>
                <div className="ed-stat-sub">Click to view &amp; redeem</div>
              </div>
            </div>

            <div className="acc-card" style={{ padding: 20 }}>
              <h2 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 700 }}>Branch-wise Verification Summary</h2>
              <table className="acc-table">
                <thead>
                  <tr>
                    <th>Branch</th>
                    <th>Pending</th>
                    <th>Verified</th>
                    <th>Missed</th>
                    <th>Verified Fund</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.branch_breakdown || []).length === 0 ? (
                    <tr><td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: 24 }}>No transactions found for assigned branches.</td></tr>
                  ) : (data?.branch_breakdown || []).map(b => (
                    <tr key={b.branch}>
                      <td style={{ fontWeight: 600 }}>{b.branch}</td>
                      <td style={{ color: '#d97706', fontWeight: 600 }}>{b.pending_count}</td>
                      <td style={{ color: '#16a34a', fontWeight: 600 }}>{b.verified_count}</td>
                      <td style={{ color: '#dc2626', fontWeight: 600 }}>{b.missed_count}</td>
                      <td style={{ fontWeight: 700 }}>{fmt(b.verified_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 20, marginTop: 22 }}>
              <div className="acc-card" style={{ padding: 20 }}>
                <h2 style={{ margin: '0 0 14px', fontSize: 17, fontWeight: 700 }}>Platform-wise Verification Summary</h2>
                <table className="acc-table">
                  <thead>
                    <tr>
                      <th>Platform</th>
                      <th>Pending</th>
                      <th>Verified</th>
                      <th>Rejected</th>
                      <th>Verified Fund</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.platform_breakdown || []).length === 0 ? (
                      <tr><td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: 20 }}>No platform data.</td></tr>
                    ) : (data?.platform_breakdown || []).map(p => (
                      <tr key={p.platform}>
                        <td style={{ fontWeight: 600 }}>{p.platform}</td>
                        <td style={{ color: '#d97706', fontWeight: 600 }}>{p.pending_count}</td>
                        <td style={{ color: '#16a34a', fontWeight: 600 }}>{p.verified_count}</td>
                        <td style={{ color: '#dc2626', fontWeight: 600 }}>{p.missed_count}</td>
                        <td style={{ fontWeight: 700 }}>{fmt(p.verified_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="acc-card" style={{ padding: 20 }}>
                <h2 style={{ margin: '0 0 14px', fontSize: 17, fontWeight: 700 }}>Service-wise Verification Summary</h2>
                <table className="acc-table">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Pending</th>
                      <th>Verified</th>
                      <th>Rejected</th>
                      <th>Verified Fund</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.service_breakdown || []).length === 0 ? (
                      <tr><td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: 20 }}>No service data.</td></tr>
                    ) : (data?.service_breakdown || []).map(sv => (
                      <tr key={sv.service_type}>
                        <td style={{ fontWeight: 600 }}>{sv.service_type}</td>
                        <td style={{ color: '#d97706', fontWeight: 600 }}>{sv.pending_count}</td>
                        <td style={{ color: '#16a34a', fontWeight: 600 }}>{sv.verified_count}</td>
                        <td style={{ color: '#dc2626', fontWeight: 600 }}>{sv.missed_count}</td>
                        <td style={{ fontWeight: 700 }}>{fmt(sv.verified_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
