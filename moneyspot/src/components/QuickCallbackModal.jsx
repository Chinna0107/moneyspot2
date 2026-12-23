import { useState } from 'react'
import config from '../config'

export function isBranchOpenNow() {
  const now = new Date()
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }))
  const day = ist.getDay() // 0 = Sun
  if (day === 0) return false
  const mins = ist.getHours() * 60 + ist.getMinutes()
  return mins >= 9 * 60 + 30 && mins <= 19 * 60 + 30
}

export default function QuickCallbackModal({ open, onClose }) {
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [service, setService] = useState('Spot Cash on Credit Card')

  if (!open) return null

  const handleSubmit = (e) => {
    e.preventDefault()
    const msg = encodeURIComponent(
      `Hi MoneySpot, I would like a quick callback.\nName: ${name}\nMobile: ${mobile}\nService: ${service}`
    )
    window.open(`${config.SUPPORT_WA}?text=${msg}`, '_blank', 'noopener,noreferrer')
    onClose()
  }

  return (
    <div onClick={onClose} style={{
      position: 'fixed', inset: 0, background: 'rgba(8, 12, 24, 0.72)', backdropFilter: 'blur(6px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: '#121827', color: '#F8FAFC', border: '1px solid rgba(212, 175, 55, 0.35)',
        borderRadius: 18, padding: 26, width: '100%', maxWidth: 420,
        boxShadow: '0 24px 60px rgba(0,0,0,0.45)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 19, fontWeight: 700, color: '#D4AF37' }}>Quick WhatsApp Callback</h3>
          <button type="button" onClick={onClose} style={{
            background: 'rgba(255,255,255,0.08)', color: '#F8FAFC', border: 'none',
            borderRadius: 8, padding: '5px 10px', cursor: 'pointer', fontWeight: 700
          }}>✕</button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, color: '#94A3B8', display: 'block', marginBottom: 4 }}>Your Name *</label>
            <input required value={name} onChange={e => setName(e.target.value)} placeholder="Enter your name"
              style={{ width: '100%', padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.15)', background: '#080C18', color: '#F8FAFC' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#94A3B8', display: 'block', marginBottom: 4 }}>Mobile Number *</label>
            <input required value={mobile} onChange={e => setMobile(e.target.value)} placeholder="10-digit mobile number"
              style={{ width: '100%', padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.15)', background: '#080C18', color: '#F8FAFC' }} />
          </div>
          <div>
            <label style={{ fontSize: 12, color: '#94A3B8', display: 'block', marginBottom: 4 }}>Service</label>
            <select value={service} onChange={e => setService(e.target.value)}
              style={{ width: '100%', padding: 10, borderRadius: 10, border: '1px solid rgba(255,255,255,0.15)', background: '#080C18', color: '#F8FAFC' }}>
              <option>Spot Cash on Credit Card</option>
              <option>Credit Card Bill Payments</option>
              <option>Personal Loans</option>
              <option>Business Loans</option>
              <option>Insurance Services</option>
              <option>CIBIL Score Assistance</option>
            </select>
          </div>
          <button type="submit" style={{
            padding: '11px 18px', borderRadius: 10, border: 'none',
            background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
            color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer', marginTop: 4
          }}>
            Send on WhatsApp →
          </button>
        </form>
      </div>
    </div>
  )
}
