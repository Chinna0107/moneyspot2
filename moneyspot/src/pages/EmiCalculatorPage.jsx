import { useState, useMemo, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { calculateEMI, generateAmortization, formatINR } from '../utils/emiUtils'
import { exportToExcel } from '../utils/exportUtils'
import config from '../config'
import '../styles/royalFintech.css'
import './EMICalculator.css'

const LOAN_TYPES = ['Personal Loan', 'Business Loan', 'Other Loan']

export default function EmiCalculatorPage() {
  const [loanType, setLoanType] = useState('Personal Loan')
  const [amount, setAmount] = useState(500000)
  const [rate, setRate] = useState(12)
  const [tenureUnit, setTenureUnit] = useState('years') // 'months' | 'years'
  const [tenureVal, setTenureVal] = useState(3)

  const [showSchedule, setShowSchedule] = useState(false)
  const [scheduleView, setScheduleView] = useState('monthly') // 'monthly' | 'yearly'
  const [page, setPage] = useState(1)
  const pageSize = 12

  useEffect(() => {
    document.title = 'EMI Calculator – Calculate Monthly Loan EMI | MoneySpot Fintech'
    const meta = document.querySelector('meta[name="description"]')
    if (meta) {
      meta.setAttribute('content', 'Estimate your monthly loan EMI, total interest and repayment amount using the MoneySpot Fintech EMI Calculator.')
    }
  }, [])

  const totalMonths = useMemo(() => {
    const raw = tenureUnit === 'years' ? Math.round(tenureVal * 12) : Math.round(tenureVal)
    return Math.min(360, Math.max(6, raw || 6))
  }, [tenureUnit, tenureVal])

  const results = useMemo(() => calculateEMI(amount, rate, totalMonths), [amount, rate, totalMonths])
  const { monthly, yearly } = useMemo(() => generateAmortization(amount, rate, totalMonths), [amount, rate, totalMonths])

  const activeRows = scheduleView === 'monthly' ? monthly : yearly
  const totalPages = Math.max(1, Math.ceil(activeRows.length / pageSize))
  const pagedRows = activeRows.slice((page - 1) * pageSize, page * pageSize)

  const handleReset = () => {
    setLoanType('Personal Loan')
    setAmount(500000)
    setRate(12)
    setTenureUnit('years')
    setTenureVal(3)
    setPage(1)
  }

  const handleDownloadSchedule = () => {
    exportToExcel(
      `moneyspot-emi-estimate-${loanType.toLowerCase().replace(/\s+/g, '-')}`,
      ['Note: Illustrative Estimate Only — Not an official loan approval document', '', '', '', '', ''],
      [
        ['Month', 'Opening Balance', 'EMI Amount', 'Principal Paid', 'Interest Paid', 'Closing Balance'],
        ...monthly.map(r => [r.month, Math.round(r.opening), Math.round(r.emi), Math.round(r.principalPaid), Math.round(r.interestPaid), Math.round(r.closing)])
      ]
    )
  }

  const handleWhatsApp = () => {
    const msg = encodeURIComponent(
      `Hi MoneySpot, I calculated an EMI estimate:\nLoan Type: ${loanType}\nAmount: ${formatINR(amount)}\nInterest Rate: ${rate}% p.a.\nTenure: ${totalMonths} months\nEstimated EMI: ${formatINR(results.emi)}/month`
    )
    window.open(`${config.SUPPORT_WA}?text=${msg}`, '_blank', 'noopener,noreferrer')
  }

  // SVG Doughnut math
  const radius = 64
  const circumference = 2 * Math.PI * radius
  const principalDash = (results.principalPct / 100) * circumference

  return (
    <div className="emi-page">
      <div className="emi-container">
        {/* Compact Hero */}
        <div className="emi-hero">
          <div className="emi-breadcrumb">
            <Link to="/">Home</Link> / <span>EMI Calculator</span>
          </div>
          <h1 className="emi-hero-title">
            Plan Your Finances <span className="emi-hero-gold">Smarter.</span>
          </h1>
          <p className="emi-hero-sub">
            Calculate your estimated monthly EMI, total interest and repayment amount before applying for a loan.
          </p>
        </div>

        {/* Loan Type Tabs */}
        <div className="emi-tabs">
          {LOAN_TYPES.map(t => (
            <button key={t} type="button" onClick={() => setLoanType(t)}
              className={`emi-tab ${loanType === t ? 'active' : ''}`}>
              {t}
            </button>
          ))}
        </div>

        {/* Two-Column Calculator */}
        <div className="emi-grid">
          {/* Left: Inputs */}
          <div className="emi-input-card">
            {/* Loan Amount */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label htmlFor="emi-amount" style={{ color: '#F8FAFC', fontSize: 14, fontWeight: 600 }}>Loan Amount (₹)</label>
                <input id="emi-amount" type="number" min={10000} max={5000000} step={5000} value={amount}
                  onChange={e => setAmount(Math.min(5000000, Math.max(0, Number(e.target.value))))}
                  className="rf-num"
                  style={{ width: 140, padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: '#080C18', color: '#D4AF37', fontWeight: 700, textAlign: 'right' }} />
              </div>
              <input type="range" className="emi-slider" min={10000} max={5000000} step={10000} value={amount}
                onChange={e => setAmount(Number(e.target.value))} aria-label="Loan Amount Slider" />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748B', marginTop: 4 }}>
                <span>₹10,000</span><span>₹50,00,000</span>
              </div>
            </div>

            {/* Annual Interest Rate */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <label htmlFor="emi-rate" style={{ color: '#F8FAFC', fontSize: 14, fontWeight: 600 }}>Annual Interest Rate (% p.a.)</label>
                <input id="emi-rate" type="number" min={0} max={30} step={0.1} value={rate}
                  onChange={e => setRate(Math.min(30, Math.max(0, Number(e.target.value))))}
                  className="rf-num"
                  style={{ width: 90, padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: '#080C18', color: '#D4AF37', fontWeight: 700, textAlign: 'right' }} />
              </div>
              <input type="range" className="emi-slider" min={5} max={30} step={0.25} value={rate}
                onChange={e => setRate(Number(e.target.value))} aria-label="Annual Interest Rate Slider" />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748B', marginTop: 4 }}>
                <span>5%</span><span>30%</span>
              </div>
            </div>

            {/* Loan Tenure */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
                <label htmlFor="emi-tenure" style={{ color: '#F8FAFC', fontSize: 14, fontWeight: 600 }}>Loan Tenure</label>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input id="emi-tenure" type="number" min={tenureUnit === 'years' ? 1 : 6} max={tenureUnit === 'years' ? 30 : 360}
                    value={tenureVal} onChange={e => { setTenureVal(Number(e.target.value)); setPage(1) }}
                    className="rf-num"
                    style={{ width: 76, padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)', background: '#080C18', color: '#D4AF37', fontWeight: 700, textAlign: 'right' }} />
                  <button type="button" onClick={() => {
                    if (tenureUnit === 'years') { setTenureUnit('months'); setTenureVal(totalMonths) }
                    else { setTenureUnit('years'); setTenureVal(Math.max(1, Math.round(totalMonths / 12))) }
                  }} style={{
                    padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)',
                    background: '#160D2E', color: '#F8FAFC', fontSize: 12, fontWeight: 600, cursor: 'pointer'
                  }}>
                    {tenureUnit === 'years' ? 'Years' : 'Months'} ⇄
                  </button>
                </div>
              </div>
              <input type="range" className="emi-slider"
                min={tenureUnit === 'years' ? 1 : 6}
                max={tenureUnit === 'years' ? 30 : 360}
                step={tenureUnit === 'years' ? 1 : 6}
                value={tenureVal}
                onChange={e => { setTenureVal(Number(e.target.value)); setPage(1) }} aria-label="Loan Tenure Slider" />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748B', marginTop: 4 }}>
                <span>{tenureUnit === 'years' ? '1 Year' : '6 Months'}</span>
                <span>{tenureUnit === 'years' ? '30 Years' : '360 Months'}</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', paddingTop: 6 }}>
              <button type="button" onClick={handleReset} className="emi-btn-glass">Reset</button>
              <button type="button" onClick={handleDownloadSchedule} className="emi-btn-glass">Download CSV</button>
              <button type="button" onClick={() => window.print()} className="emi-btn-glass">Print</button>
            </div>
          </div>

          {/* Right: Results & Doughnut Chart */}
          <div className="emi-result-card">
            <div style={{ textAlign: 'center', padding: '18px 14px', background: 'rgba(255,255,255,0.04)', borderRadius: 14, border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: 12, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Estimated Monthly EMI ({loanType})
              </div>
              <div className="emi-hero-emi">
                {formatINR(results.emi)}
              </div>
            </div>

            {/* Doughnut Chart */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 24, flexWrap: 'wrap' }}>
              <svg width="160" height="160" viewBox="0 0 160 160" role="img" aria-label={`Principal ${results.principalPct.toFixed(1)}%, Interest ${results.interestPct.toFixed(1)}%`}>
                <circle cx="80" cy="80" r={radius} fill="none" stroke="#7C3AED" strokeWidth="18" />
                <circle cx="80" cy="80" r={radius} fill="none" stroke="#D4AF37" strokeWidth="18"
                  strokeDasharray={`${principalDash} ${circumference}`}
                  transform="rotate(-90 80 80)" style={{ transition: 'stroke-dasharray 0.3s ease' }} />
              </svg>
              <div style={{ display: 'grid', gap: 10, fontSize: 13 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 3, background: '#D4AF37', display: 'inline-block' }} />
                  <span>Principal: <strong>{results.principalPct.toFixed(1)}%</strong></span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 3, background: '#7C3AED', display: 'inline-block' }} />
                  <span>Interest: <strong>{results.interestPct.toFixed(1)}%</strong></span>
                </div>
                <div style={{ color: '#94A3B8', fontSize: 12 }}>Tenure: {totalMonths} Months</div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              <div style={{ background: 'rgba(255,255,255,0.04)', padding: 12, borderRadius: 12 }}>
                <div style={{ fontSize: 11, color: '#94A3B8' }}>Principal</div>
                <div className="rf-num" style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>{formatINR(results.principal)}</div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.04)', padding: 12, borderRadius: 12 }}>
                <div style={{ fontSize: 11, color: '#94A3B8' }}>Total Interest</div>
                <div className="rf-num" style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>{formatINR(results.totalInterest)}</div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.04)', padding: 12, borderRadius: 12 }}>
                <div style={{ fontSize: 11, color: '#94A3B8' }}>Total Payable</div>
                <div className="rf-num" style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>{formatINR(results.totalRepayment)}</div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Link to="/contact" className="emi-btn-gold" style={{ width: '100%' }}>Enquire Now →</Link>
              <button type="button" onClick={handleWhatsApp} className="emi-btn-wa" style={{ width: '100%' }}>
                WhatsApp Enquiry
              </button>
            </div>
          </div>
        </div>

        {/* Amortization Schedule */}
        <div className="emi-schedule-card" style={{ marginTop: 28 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Repayment Schedule (Amortization)</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {showSchedule && (
                <>
                  <button type="button" onClick={() => { setScheduleView('monthly'); setPage(1) }}
                    className={scheduleView === 'monthly' ? 'emi-btn-gold' : 'emi-btn-glass'} style={{ padding: '7px 14px', fontSize: 12 }}>
                    Monthly
                  </button>
                  <button type="button" onClick={() => { setScheduleView('yearly'); setPage(1) }}
                    className={scheduleView === 'yearly' ? 'emi-btn-gold' : 'emi-btn-glass'} style={{ padding: '7px 14px', fontSize: 12 }}>
                    Yearly
                  </button>
                </>
              )}
              <button type="button" onClick={() => setShowSchedule(s => !s)} className="emi-btn-glass" style={{ padding: '7px 14px', fontSize: 12 }}>
                {showSchedule ? 'Collapse ▲' : 'Expand Schedule ▼'}
              </button>
            </div>
          </div>

          {showSchedule && (
            <>
              <div style={{ overflowX: 'auto', marginTop: 16 }}>
                <table className="emi-table">
                  <thead>
                    <tr style={{ background: '#160D2E', textAlign: 'left' }}>
                      <th style={{ padding: 10 }}>{scheduleView === 'monthly' ? 'Month' : 'Year'}</th>
                      <th style={{ padding: 10 }}>Opening Balance</th>
                      <th style={{ padding: 10 }}>EMI Amount</th>
                      <th style={{ padding: 10 }}>Principal Paid</th>
                      <th style={{ padding: 10 }}>Interest Paid</th>
                      <th style={{ padding: 10 }}>Closing Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRows.map(row => (
                      <tr key={scheduleView === 'monthly' ? row.month : row.year} style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                        <td style={{ padding: 10, fontWeight: 700 }}>{scheduleView === 'monthly' ? row.month : `Year ${row.year}`}</td>
                        <td className="rf-num" style={{ padding: 10 }}>{formatINR(row.opening)}</td>
                        <td className="rf-num" style={{ padding: 10 }}>{formatINR(row.emi)}</td>
                        <td className="rf-num" style={{ padding: 10, color: '#D4AF37' }}>{formatINR(row.principalPaid)}</td>
                        <td className="rf-num" style={{ padding: 10, color: '#A78BFA' }}>{formatINR(row.interestPaid)}</td>
                        <td className="rf-num" style={{ padding: 10, fontWeight: 700 }}>{formatINR(row.closing)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 14, alignItems: 'center' }}>
                  <button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="rf-btn-outline" style={{ padding: '6px 12px', fontSize: 12 }}>Prev</button>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>Page {page} of {totalPages}</span>
                  <button type="button" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} className="rf-btn-outline" style={{ padding: '6px 12px', fontSize: 12 }}>Next</button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Disclaimer */}
        <p style={{ marginTop: 22, fontSize: 12, color: '#94A3B8', lineHeight: 1.6, textAlign: 'center' }}>
          The EMI calculator provides indicative estimates based on the information entered. Actual interest rates, EMI amounts, processing fees, eligibility and loan terms may vary depending on the lender and applicable conditions.
        </p>
      </div>
    </div>
  )
}
