import { useState, useEffect, useCallback } from 'react'
import {
  MdVerifiedUser, MdMonetizationOn, MdEmail, MdPhone, MdBadge,
  MdAccountBalance, MdCheckCircle, MdCancel, MdPendingActions,
  MdLogin, MdLogout, MdClose, MdPerson, MdFreeBreakfast, MdPlayArrow
} from 'react-icons/md'
import AccountantSidebar from '../../components/accountant/AccountantSidebar'
import config from '../../config'
import { getCurrentToken } from '../../utils/tokenUtils'
import { resolveAvatarUrl, handleImageFallback } from '../../utils/fileUrl'
import './Accountant.css'
import './AccountantProfile.css'

function ChangePasswordModal({ onClose }) {
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm_password: '' })
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const handleSubmit = async e => {
    e.preventDefault()
    if (form.new_password !== form.confirm_password) { setErr('Passwords do not match'); return }
    setSaving(true); setMsg(''); setErr('')
    try {
      const r = await fetch(`${config.API_URL}/auth/change-password`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentToken()}` },
        body: JSON.stringify({ current_password: form.current_password, new_password: form.new_password })
      })
      const d = await r.json()
      if (!r.ok) setErr(d.error || 'Failed to update password')
      else { setMsg('Password updated successfully'); setTimeout(onClose, 2000) }
    } catch (e) { setErr(e.message) }
    setSaving(false)
  }

  return (
    <div className="ap-modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="ap-modal">
        <div className="ap-modal-header">
          <div>
            <div style={{ color: '#fff', fontWeight: 800, fontSize: 18 }}>🔒 Change Password</div>
            <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13, marginTop: 4 }}>Keep your account secure</div>
          </div>
          <button className="ap-modal-close" onClick={onClose}><MdClose size={18} /></button>
        </div>
        <div className="ap-modal-body">
          {msg && <div className="ap-alert ap-alert-success">✅ {msg}</div>}
          {err && <div className="ap-alert ap-alert-error">❌ {err}</div>}
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {[
              { key: 'current_password', label: '🔑 Current Password' },
              { key: 'new_password', label: '🔒 New Password' },
              { key: 'confirm_password', label: '✅ Confirm New Password' },
            ].map(({ key, label }) => (
              <div key={key}>
                <label className="ap-input-label">{label}</label>
                <input required type="password" placeholder="••••••••" className="ap-input"
                  value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} />
              </div>
            ))}
            <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
              <button type="button" className="ap-btn-ghost" onClick={onClose}>Cancel</button>
              <button type="submit" className="ap-btn-gold" disabled={saving} style={{ flex: 2 }}>
                {saving ? 'Updating...' : '🔒 Update Password'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

export default function AccountantProfile() {
  const [profile, setProfile] = useState(null)
  const [stats, setStats] = useState(null)
  const [att, setAtt] = useState(null)
  const [attLoading, setAttLoading] = useState(false)
  const [attMsg, setAttMsg] = useState('')
  const [loading, setLoading] = useState(true)
  const [showPwModal, setShowPwModal] = useState(false)

  const loadProfile = useCallback(async () => {
    const headers = { Authorization: `Bearer ${getCurrentToken()}` }
    try {
      const [meRes, dashRes, attRes] = await Promise.all([
        fetch(`${config.API_URL}/auth/me`, { headers }),
        fetch(`${config.API_URL}/accountant/dashboard`, { headers }),
        fetch(`${config.API_URL}/accountant/attendance/today`, { headers }).catch(() => null)
      ])
      if (meRes.ok) setProfile(await meRes.json())
      if (dashRes.ok) { const d = await dashRes.json(); setStats(d.stats || null) }
      if (attRes && attRes.ok) setAtt(await attRes.json())
    } catch (_) {}
    finally { setLoading(false) }
  }, [])

  useEffect(() => { loadProfile() }, [loadProfile])

  const handleAttendance = async (type) => {
    setAttLoading(true); setAttMsg('')
    try {
      const r = await fetch(`${config.API_URL}/accountant/attendance/mark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getCurrentToken()}` },
        body: JSON.stringify({ type })
      })
      const d = await r.json()
      if (r.ok) { setAttMsg(d.message); loadProfile() }
      else setAttMsg('❌ ' + (d.error || 'Failed'))
    } finally { setAttLoading(false) }
  }

  const branches = Array.isArray(profile?.assigned_branches) && profile.assigned_branches.length
    ? profile.assigned_branches
    : (profile?.branch ? profile.branch.split(',').map(b => b.trim()).filter(Boolean) : [])

  const initials = profile?.name?.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) || 'AC'
  const accId = profile?.id ? `AC-${String(profile.id).padStart(5, '0')}` : '—'
  const joinDate = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })
    : '—'

  const v = Number(stats?.verified_count || 0)
  const m = Number(stats?.missed_count || 0)
  const p = Number(stats?.pending_count || 0)
  const total = v + m + p
  const pct = total > 0 ? Math.round(((v + m) / total) * 100) : 0

  // Shift progress — exclude lunch time
  const now = new Date()
  let shiftPct = 0
  if (att?.check_in && !att?.check_out) {
    const [hh, mm] = att.check_in.split(':').map(Number)
    const totalElapsed = (now.getHours() * 60 + now.getMinutes()) - (hh * 60 + mm)
    const lunchMins = att?.lunch_start && att?.lunch_end
      ? (() => { const [lh, lm] = att.lunch_start.split(':').map(Number); const [rh, rm] = att.lunch_end.split(':').map(Number); return Math.max(0, (rh * 60 + rm) - (lh * 60 + lm)) })()
      : 0
    const netElapsed = Math.max(0, totalElapsed - lunchMins)
    if (netElapsed > 0) shiftPct = Math.min(100, Math.round((netElapsed / (9 * 60)) * 100))
  }

  return (
    <div className="acc-shell">
      <AccountantSidebar />
      <main className="sa-main acc-main">
        {/* Page Header */}
        <div className="acc-header">
          <div>
            <h1 className="acc-title">My Profile</h1>
            <p className="acc-subtitle">Accountant identity, attendance, verification summary &amp; security</p>
          </div>
          <button type="button" className="ap-change-pw-btn" onClick={() => setShowPwModal(true)}>
            🔒 Change Password
          </button>
        </div>

        {loading ? (
          <div className="ap-loading">
            <div className="ap-spinner" />
            <div>Loading Profile...</div>
          </div>
        ) : (
          <>
            {/* ── ID CARD ── */}
            <div className="ap-page">
              <div className="ap-orb ap-orb1" />
              <div className="ap-orb ap-orb2" />
              <div className="ap-orb ap-orb3" />

              <div className="ap-content">
                <div className="ap-id-wrap">
                  <div className="ap-id-card">
                    <div className="ap-id-header">
                      <div className="ap-id-logo">💰 MoneySpot</div>
                      <div className="ap-id-type">Accountant Card</div>
                    </div>
                    <div className="ap-id-body">
                      <div className="ap-id-photo">
                        {profile?.photo_url
                          ? <img
                              src={resolveAvatarUrl(profile.photo_url)}
                              alt={profile.name}
                              className="ap-id-photo-img"
                              onError={e => handleImageFallback(e, profile.photo_url, img => { img.style.display = 'none'; img.nextSibling?.style && (img.nextSibling.style.display = 'flex') })}
                            />
                          : null}
                        <div className="ap-id-initials" style={profile?.photo_url ? { display: 'none' } : {}}>{initials}</div>
                        <div className="ap-id-role-dot" />
                      </div>
                      <div className="ap-id-info">
                        <div className="ap-id-name">{profile?.name || '—'}</div>
                        <div className="ap-id-role-badge">
                          <MdVerifiedUser size={12} /> Accountant
                        </div>
                        <div className="ap-id-branch">
                          🏢 {branches.length ? branches.join(', ') : 'No Branch Assigned'}
                        </div>
                        <div className="ap-id-fields">
                          <div className="ap-id-field">
                            <span className="ap-id-field-label">Account ID</span>
                            <span className="ap-id-field-val ap-id-empid">{accId}</span>
                          </div>
                          <div className="ap-id-field">
                            <span className="ap-id-field-label">Mobile</span>
                            <span className="ap-id-field-val">{profile?.mobile || '—'}</span>
                          </div>
                          <div className="ap-id-field">
                            <span className="ap-id-field-label">PAN</span>
                            <span className="ap-id-field-val">{profile?.pan || '—'}</span>
                          </div>
                          <div className="ap-id-field">
                            <span className="ap-id-field-label">Aadhar</span>
                            <span className="ap-id-field-val">{profile?.aadhar || '—'}</span>
                          </div>
                          <div className="ap-id-field">
                            <span className="ap-id-field-label">Joined</span>
                            <span className="ap-id-field-val">{joinDate}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="ap-id-footer">
                      <div className="ap-id-coins"><MdMonetizationOn size={16} /> {profile?.coins || 0} Coins</div>
                      <div className="ap-id-footer-id">{accId}</div>
                      <div className="ap-id-status">● Active</div>
                    </div>
                  </div>
                </div>

                {/* ── ATTENDANCE ── */}
                <div className="ap-section-wrap">
                  <div className="ap-section-card">
                    <div className="ap-section-header">
                      <span className="ap-section-icon">🕒</span>
                      <h2>Today&apos;s Attendance</h2>
                      {att?.check_in && (
                        <span className="ap-badge-green">Present</span>
                      )}
                    </div>
                    <div className="ap-section-body">
                      {attMsg && (
                        <div className={`ap-alert ${attMsg.startsWith('❌') ? 'ap-alert-error' : 'ap-alert-success'}`} style={{ marginBottom: 12 }}>
                          {attMsg.startsWith('❌') ? attMsg : `✅ ${attMsg}`}
                        </div>
                      )}

                      {/* Time grid */}
                      <div className="ap-att-grid">
                        <div className="ap-att-box">
                          <div className="ap-att-label">Check In</div>
                          <div className="ap-att-time" style={{ color: att?.check_in ? '#059669' : '#94a3b8' }}>
                            {att?.check_in || '—'}
                          </div>
                        </div>
                        <div className="ap-att-divider" />
                        <div className="ap-att-box">
                          <div className="ap-att-label">Lunch</div>
                          <div className="ap-att-time" style={{ fontSize: 16, color: att?.lunch_start ? '#d97706' : '#94a3b8' }}>
                            {att?.lunch_start ? `${att.lunch_start}${att?.lunch_end ? ` → ${att.lunch_end}` : ' (out)'}` : '—'}
                          </div>
                        </div>
                        <div className="ap-att-divider" />
                        <div className="ap-att-box">
                          <div className="ap-att-label">Check Out</div>
                          <div className="ap-att-time" style={{ color: att?.check_out ? '#dc2626' : '#94a3b8' }}>
                            {att?.check_out || (att?.check_in ? 'Pending' : '—')}
                          </div>
                          {att?.minutes > 0 && (
                            <div className="ap-att-mins">⏱ {Math.floor(att.minutes / 60)}h {att.minutes % 60}m net</div>
                          )}
                        </div>
                      </div>

                      {/* Shift tracker — only when active (not on lunch, not checked out) */}
                      {att?.check_in && !att?.check_out && !att?.lunch_start && (
                        <div className="ap-shift-tracker">
                          <div className="ap-shift-header">
                            <span>Shift Progress (net)</span>
                            <span>{shiftPct}% of 9h</span>
                          </div>
                          <div className="ap-progress-track">
                            <div className="ap-progress-fill" style={{ width: `${shiftPct}%` }} />
                          </div>
                          <p className="ap-shift-tip">💡 Stay focused and take short breaks!</p>
                        </div>
                      )}

                      {/* On lunch banner */}
                      {att?.lunch_start && !att?.lunch_end && (
                        <div className="ap-lunch-banner">🍽️ On lunch break since {att.lunch_start} — resume when back</div>
                      )}

                      {/* Coins earned on checkout */}
                      {att?.check_out && att?.minutes > 0 && (
                        <div className="ap-duration-box">
                          <span>⏱ Net Work Time</span>
                          <strong>{Math.floor(att.minutes / 60)}h {att.minutes % 60}m
                            {att.minutes >= 500 ? ' ✅' : ` (${500 - att.minutes}m to coins)`}
                          </strong>
                        </div>
                      )}

                      {/* 4 action buttons */}
                      <div className="ap-att-btns">
                        <button className="ap-att-btn ap-att-in"
                          onClick={() => handleAttendance('check_in')}
                          disabled={attLoading || !!att?.check_in}>
                          <MdLogin /> {att?.check_in ? `In ${att.check_in}` : 'Check In'}
                        </button>
                        <button className="ap-att-btn ap-att-lunch"
                          onClick={() => handleAttendance('lunch_start')}
                          disabled={attLoading || !att?.check_in || !!att?.lunch_start || !!att?.check_out}>
                          <MdFreeBreakfast /> {att?.lunch_start ? `Lunch ${att.lunch_start}` : 'Lunch'}
                        </button>
                        <button className="ap-att-btn ap-att-resume"
                          onClick={() => handleAttendance('lunch_end')}
                          disabled={attLoading || !att?.lunch_start || !!att?.lunch_end || !!att?.check_out}>
                          <MdPlayArrow /> {att?.lunch_end ? `Back ${att.lunch_end}` : 'Resume'}
                        </button>
                        <button className="ap-att-btn ap-att-out"
                          onClick={() => handleAttendance('check_out')}
                          disabled={attLoading || !att?.check_in || !!att?.check_out || (!!att?.lunch_start && !att?.lunch_end)}>
                          <MdLogout /> {att?.check_out ? `Out ${att.check_out}` : 'Check Out'}
                        </button>
                      </div>

                      {/* Coins rule hint */}
                      <div className="ap-coins-rule">
                        🪙 Work &gt;500 min net to earn coins — same as employees
                      </div>

                      {att?.check_in && att?.check_out && (
                        <div className="ap-att-done">🔒 Attendance completed for today.</div>
                      )}
                    </div>
                  </div>
                </div>

                {/* ── VERIFICATION STATS ── */}
                <div className="ap-section-wrap">
                  <div className="ap-section-card">
                    <div className="ap-section-header">
                      <span className="ap-section-icon">📊</span>
                      <h2>Verification Summary</h2>
                    </div>
                    <div className="ap-section-body">
                      <div className="ap-stats-row">
                        <div className="ap-stat-box" style={{ '--c': '#16a34a', '--bg': '#f0fdf4' }}>
                          <MdCheckCircle size={22} color="#16a34a" />
                          <div className="ap-stat-val" style={{ color: '#166534' }}>{v}</div>
                          <div className="ap-stat-lbl" style={{ color: '#166534' }}>Verified</div>
                        </div>
                        <div className="ap-stat-box" style={{ '--c': '#dc2626', '--bg': '#fef2f2' }}>
                          <MdCancel size={22} color="#dc2626" />
                          <div className="ap-stat-val" style={{ color: '#991b1b' }}>{m}</div>
                          <div className="ap-stat-lbl" style={{ color: '#991b1b' }}>Missed</div>
                        </div>
                        <div className="ap-stat-box" style={{ '--c': '#d97706', '--bg': '#fffbeb' }}>
                          <MdPendingActions size={22} color="#d97706" />
                          <div className="ap-stat-val" style={{ color: '#92400e' }}>{p}</div>
                          <div className="ap-stat-lbl" style={{ color: '#92400e' }}>Pending</div>
                        </div>
                      </div>
                      <div style={{ marginTop: 16 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b', marginBottom: 6 }}>
                          <span>Verification Completion</span>
                          <strong>{pct}%</strong>
                        </div>
                        <div style={{ height: 10, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #2563eb, #10b981)', borderRadius: 99, transition: 'width 1s ease' }} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ── CONTACT INFO ── */}
                <div className="ap-section-wrap">
                  <div className="ap-section-card">
                    <div className="ap-section-header">
                      <span className="ap-section-icon"><MdPerson size={20} /></span>
                      <h2>Contact &amp; Identity</h2>
                    </div>
                    <div className="ap-section-body">
                      <div className="ap-info-grid">
                        <div className="ap-info-item">
                          <div className="ap-info-label"><MdEmail size={13} /> Email</div>
                          <div className="ap-info-val">{profile?.email || '—'}</div>
                        </div>
                        <div className="ap-info-item">
                          <div className="ap-info-label"><MdPhone size={13} /> Mobile</div>
                          <div className="ap-info-val">{profile?.mobile || '—'}</div>
                        </div>
                        <div className="ap-info-item">
                          <div className="ap-info-label"><MdBadge size={13} /> PAN</div>
                          <div className="ap-info-val">{profile?.pan || '—'}</div>
                        </div>
                        <div className="ap-info-item">
                          <div className="ap-info-label"><MdBadge size={13} /> Aadhar</div>
                          <div className="ap-info-val">{profile?.aadhar || '—'}</div>
                        </div>
                      </div>
                      <div style={{ marginTop: 16 }}>
                        <div className="ap-info-label" style={{ marginBottom: 10 }}>
                          <MdAccountBalance size={13} /> Assigned Branches ({branches.length})
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {branches.length ? branches.map(b => (
                            <span key={b} className="ap-branch-pill">{b}</span>
                          )) : <span style={{ color: '#64748b', fontSize: 13 }}>No branches assigned</span>}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {showPwModal && <ChangePasswordModal onClose={() => setShowPwModal(false)} />}
    </div>
  )
}
