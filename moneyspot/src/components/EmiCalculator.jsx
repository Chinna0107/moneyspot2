import { useState } from 'react'

export default function EmiCalculator() {
  const [amount, setAmount] = useState(500000)
  const [rate, setRate] = useState(12)
  const [months, setMonths] = useState(24)

  const r = rate / 12 / 100
  const emi = r === 0
    ? amount / months
    : (amount * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1)
  const totalPayable = emi * months
  const totalInterest = totalPayable - amount

  const fmt = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`

  return (
    <div style={{
      background: '#121827', color: '#F8FAFC', border: '1px solid rgba(212, 175, 55, 0.28)',
      borderRadius: 16, padding: 22, marginTop: 22
    }}>
      <h3 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 700, color: '#D4AF37' }}>
        EMI Estimator
      </h3>
      <div style={{ display: 'grid', gap: 14 }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
            <span style={{ color: '#94A3B8' }}>Loan Amount</span>
            <strong>{fmt(amount)}</strong>
          </div>
          <input type="range" min={50000} max={5000000} step={25000} value={amount}
            onChange={e => setAmount(Number(e.target.value))} style={{ width: '100%', accentColor: '#D4AF37' }} />
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
            <span style={{ color: '#94A3B8' }}>Interest Rate (p.a.)</span>
            <strong>{rate}%</strong>
          </div>
          <input type="range" min={8} max={24} step={0.5} value={rate}
            onChange={e => setRate(Number(e.target.value))} style={{ width: '100%', accentColor: '#D4AF37' }} />
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
            <span style={{ color: '#94A3B8' }}>Tenure (Months)</span>
            <strong>{months} Months</strong>
          </div>
          <input type="range" min={6} max={60} step={6} value={months}
            onChange={e => setMonths(Number(e.target.value))} style={{ width: '100%', accentColor: '#D4AF37' }} />
        </div>
      </div>

      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 18,
        paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.1)', textAlign: 'center'
      }}>
        <div>
          <div style={{ fontSize: 11, color: '#94A3B8' }}>Monthly EMI</div>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#D4AF37' }}>{fmt(emi)}</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: '#94A3B8' }}>Total Interest</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{fmt(totalInterest)}</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: '#94A3B8' }}>Total Payable</div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{fmt(totalPayable)}</div>
        </div>
      </div>
    </div>
  )
}
