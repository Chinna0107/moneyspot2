export function formatINR(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(Number(value) || 0))
}

export function calculateEMI(principal, annualRate, months) {
  const P = Math.max(0, Number(principal) || 0)
  const N = Math.max(1, Math.round(Number(months) || 1))
  const R = Math.max(0, Number(annualRate) || 0) / 12 / 100

  let emi = 0
  if (R === 0) {
    emi = P / N
  } else {
    const pow = Math.pow(1 + R, N)
    emi = (P * R * pow) / (pow - 1)
  }

  if (!Number.isFinite(emi)) emi = 0
  const totalRepayment = emi * N
  const totalInterest = Math.max(0, totalRepayment - P)
  const principalPct = totalRepayment > 0 ? (P / totalRepayment) * 100 : 100
  const interestPct = totalRepayment > 0 ? (totalInterest / totalRepayment) * 100 : 0

  return {
    emi,
    principal: P,
    totalInterest,
    totalRepayment,
    months: N,
    principalPct,
    interestPct,
  }
}

export function generateAmortization(principal, annualRate, months) {
  const P = Math.max(0, Number(principal) || 0)
  const N = Math.max(1, Math.round(Number(months) || 1))
  const R = Math.max(0, Number(annualRate) || 0) / 12 / 100
  const { emi } = calculateEMI(P, annualRate, N)

  const monthly = []
  let balance = P
  let cumPrincipal = 0
  let cumInterest = 0

  for (let m = 1; m <= N; m++) {
    const opening = balance
    const interest = R === 0 ? 0 : opening * R
    let principalPaid = emi - interest
    let emiPaid = emi
    if (m === N || principalPaid > opening) {
      principalPaid = opening
      emiPaid = principalPaid + interest
    }
    const closing = Math.max(0, opening - principalPaid)
    balance = closing
    cumPrincipal += principalPaid
    cumInterest += interest

    monthly.push({
      month: m,
      year: Math.ceil(m / 12),
      opening,
      emi: emiPaid,
      principalPaid,
      interestPaid: interest,
      closing,
      cumPrincipal,
      cumInterest,
    })
  }

  const yearlyMap = new Map()
  monthly.forEach(row => {
    if (!yearlyMap.has(row.year)) {
      yearlyMap.set(row.year, {
        year: row.year,
        opening: row.opening,
        emi: 0,
        principalPaid: 0,
        interestPaid: 0,
        closing: row.closing,
      })
    }
    const y = yearlyMap.get(row.year)
    y.emi += row.emi
    y.principalPaid += row.principalPaid
    y.interestPaid += row.interestPaid
    y.closing = row.closing
  })

  return { monthly, yearly: Array.from(yearlyMap.values()) }
}
