import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { gsap } from 'gsap'
import { useRoleBasedAuth } from '../hooks/useRoleBasedAuth'
import config from '../config'
import logoImg from '../assets/icons png/MS Logo.png'
import fullLogoImg from '../assets/icons png/Full Logo.png'
import nameImg from '../assets/icons png/Money Spot Logo.png'
import './Login.css'

const particles = [
  { left: '12%', top: '18%', w: 5, h: 5, delay: 0 },
  { left: '82%', top: '22%', w: 4, h: 4, delay: 0.6 },
  { left: '70%', top: '70%', w: 7, h: 7, delay: 1.1 },
  { left: '20%', top: '75%', w: 5, h: 5, delay: 1.6 },
  { left: '55%', top: '12%', w: 3, h: 3, delay: 0.9 },
  { left: '88%', top: '50%', w: 4, h: 4, delay: 1.3 },
]

export default function LoginAccountant() {
  const [step, setStep] = useState(1)
  const [form, setForm] = useState({ email: '', password: '', mpin: '', otp: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const { saveAuthData } = useRoleBasedAuth()
  const navigate = useNavigate()

  useEffect(() => {
    gsap.fromTo('.login-card',
      { opacity: 0, y: 50, scale: 0.92 },
      { opacity: 1, y: 0, scale: 1, duration: 0.8, ease: 'back.out(1.4)' })
    gsap.to('.login-particle', {
      y: 'random(-25,25)', x: 'random(-15,15)',
      duration: 'random(2,4)', repeat: -1, yoyo: true,
      ease: 'sine.inOut', stagger: { each: 0.4, from: 'random' },
    })
  }, [])

  const postAuth = async (endpoint, body) => {
    setLoading(true)
    setError('')
    setSuccess('')
    try {
      const res = await fetch(`${config.API_URL}/auth/accountant/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Authentication failed')
      return data
    } catch (err) {
      setError(err.message)
      return null
    } finally {
      setLoading(false)
    }
  }

  const handleStep1 = async e => {
    e.preventDefault()
    const data = await postAuth('login', { email: form.email, password: form.password })
    if (data) {
      setSuccess('Credentials verified. Enter your 4-digit MPIN.')
      setStep(2)
    }
  }

  const handleStep2 = async e => {
    e.preventDefault()
    const data = await postAuth('verify-mpin', { email: form.email, mpin: form.mpin })
    if (data?.step === 3) {
      setSuccess('OTP sent to your registered mobile.')
      setStep(3)
    }
  }

  const handleStep3 = async e => {
    e.preventDefault()
    const data = await postAuth('verify-otp', { email: form.email, otp: form.otp })
    if (data?.token) {
      saveAuthData(data.token, data.user, 'accountant')
      navigate('/accountant/dashboard')
    }
  }

  return (
    <div className="login-page">
      <div className="login-particles">
        {particles.map((p, i) => (
          <span key={i} className="login-particle"
            style={{ left: p.left, top: p.top, width: p.w, height: p.h, animationDelay: `${p.delay}s` }} />
        ))}
      </div>

      <div className="login-layout">
        <div className="login-image-panel">
          <img src={logoImg} alt="MoneySpot" className="login-banner-img" />
          <div className="login-image-overlay">
            <img src={fullLogoImg} alt="MoneySpot" className="login-image-logo" />
            <p className="login-image-tagline">Your trusted financial partner</p>
          </div>
        </div>

        <div className="login-card">
          <div className="login-logo">
            <img src={logoImg} alt="MoneySpot" className="login-logo-img" />
            <img src={nameImg} alt="MoneySpot" className="login-name-img" />
          </div>

          <div style={{
            display: 'inline-block', margin: '0 auto 10px', padding: '4px 12px',
            borderRadius: 20, background: 'rgba(37, 99, 235, 0.12)', color: '#60a5fa',
            fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase'
          }}>
            Accountant Portal
          </div>
          <h2>Accountant Login</h2>

          <div className="login-steps">
            <span className={`step-dot ${step >= 1 ? (step === 1 ? 'active' : 'done') : ''}`}>1</span>
            <span className="step-sep">›</span>
            <span className={`step-dot ${step >= 2 ? (step === 2 ? 'active' : 'done') : ''}`}>2</span>
            <span className="step-sep">›</span>
            <span className={`step-dot ${step === 3 ? 'active' : ''}`}>3</span>
          </div>

          {error && <div className="login-alert login-alert-error">❌ {error}</div>}
          {success && <div className="login-alert login-alert-success">{success}</div>}

          {step === 1 && (
            <>
              <p className="login-sub">Enter your email and password</p>
              <form onSubmit={handleStep1}>
                <div className="form-group">
                  <label>Email Address</label>
                  <input required type="email" placeholder="accountant@moneyspotfintech.com"
                    value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
                </div>
                <div className="form-group">
                  <label>Password</label>
                  <input required type="password" placeholder="••••••••"
                    value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
                </div>
                <button type="submit" className="btn-login-submit" disabled={loading}>
                  {loading ? 'Verifying...' : 'Continue →'}
                </button>
              </form>
            </>
          )}

          {step === 2 && (
            <>
              <p className="login-sub">Enter your 4-digit security MPIN</p>
              <form onSubmit={handleStep2}>
                <div className="form-group">
                  <label>4-Digit MPIN</label>
                  <input required type="password" maxLength={4} pattern="\d{4}" placeholder="••••"
                    style={{ letterSpacing: '0.4em', textAlign: 'center', fontSize: 18, fontWeight: 700 }}
                    value={form.mpin} onChange={e => setForm({ ...form, mpin: e.target.value.replace(/\D/g, '') })} />
                </div>
                <button type="submit" className="btn-login-submit" disabled={loading}>
                  {loading ? 'Sending OTP...' : 'Send OTP →'}
                </button>
                <button type="button" className="btn-back" onClick={() => { setStep(1); setError(''); setSuccess('') }}>
                  ← Back
                </button>
              </form>
            </>
          )}

          {step === 3 && (
            <>
              <p className="login-sub">Enter the 6-digit OTP sent to your mobile</p>
              <form onSubmit={handleStep3}>
                <div className="form-group">
                  <label>6-Digit OTP</label>
                  <input required type="text" maxLength={6} placeholder="123456"
                    style={{ letterSpacing: '0.35em', textAlign: 'center', fontSize: 18, fontWeight: 700 }}
                    value={form.otp} onChange={e => setForm({ ...form, otp: e.target.value.replace(/\D/g, '') })} />
                </div>
                <button type="submit" className="btn-login-submit" disabled={loading}>
                  {loading ? 'Signing In...' : '🔓 Verify & Sign In'}
                </button>
                <button type="button" className="btn-back" onClick={() => { setStep(2); setError(''); setSuccess('') }}>
                  ← Back
                </button>
              </form>
            </>
          )}

          <div style={{ marginTop: 18, textAlign: 'center', fontSize: 13, color: '#64748b' }}>
            <Link to="/login/employee" style={{ color: '#6366f1', textDecoration: 'none', fontWeight: 600 }}>Employee / Admin Login</Link>
            <span style={{ margin: '0 8px' }}>·</span>
            <Link to="/login/superadmin" style={{ color: '#6366f1', textDecoration: 'none', fontWeight: 600 }}>SuperAdmin Login</Link>
          </div>
        </div>
      </div>
    </div>
  )
}
