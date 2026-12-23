require('dotenv').config()
const express = require('express')
const cors = require('cors')
const pool = require('./db')
const authRoutes = require('./routes/auth')
const dashRoutes = require('./routes/dashboard')
const customerRoutes = require('./routes/customers')
const masterRoutes = require('./routes/master')
const financeRoutes = require('./routes/finance')
const leadsRoutes = require('./routes/leads')
const fraudRoutes = require('./routes/fraud')
const notifRoutes = require('./routes/notifications')
const uploadRoutes = require('./routes/upload')
const filesRoutes = require('./routes/files')
const { checkS3Health, isS3Configured } = require('./utils/s3')
const { router: customerAuthRoutes } = require('./routes/customerAuth')
const kycRoutes = require('./routes/kycRoutes')
const targetsRouter = require('./routes/targets');
const otpRoutes = require('./routes/otpRoutes')
const galleryRoutes = require('./routes/gallery')
const careersRoutes = require('./routes/careers')
const branchTransfersRoutes = require('./routes/branchTransfers')
const accountantRoutes = require('./routes/accountant')

const app = express()
const PORT = process.env.PORT || 3000

// Trust Nginx / ALB reverse proxy headers (X-Forwarded-Proto, X-Forwarded-For) on EC2
app.set('trust proxy', 1)

const extraOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean)

const allowedOrigins = Array.from(new Set([
  "http://localhost:5173",
  "http://localhost:5175",
  "http://localhost:3000",
  "https://moneyspotfintech.com",
  "https://www.moneyspotfintech.com",
  "https://login.moneyspotfintech.com",
  "https://moneyspot-nu.vercel.app",
  ...extraOrigins,
]))

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);

// app.use(cors({ origin: '*' }))
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Debug middleware
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.includes('/export/')) {
    console.log(`[${req.method}] ${req.path}`, req.method !== 'GET' ? 'body:' : 'query:', req.method !== 'GET' ? req.body : req.query)
  }
  next()
})

app.get('/', (req, res) => res.json({ message: 'MoneySpot API running' }))

// ── Visitor tracking ──────────────────────────────────────────
app.post('/visitors/track', async (req, res) => {
  const { visitor_id } = req.body
  if (!visitor_id) return res.json({ ok: false })
  try {
    // Insert only once per visitor_id per calendar day (IST) — refreshes don't count
    await pool.query(
      `INSERT INTO visitors (visitor_id)
       VALUES ($1)
       ON CONFLICT (visitor_id, DATE(visited_at + INTERVAL '5 hours 30 minutes')) DO NOTHING`,
      [visitor_id]
    )
    res.json({ ok: true })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

app.get('/visitors/counts', async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT
        COUNT(DISTINCT visitor_id) FILTER (WHERE DATE(visited_at + INTERVAL '5 hours 30 minutes') = CURRENT_DATE) AS today,
        COUNT(DISTINCT visitor_id) FILTER (WHERE DATE_TRUNC('month', visited_at + INTERVAL '5 hours 30 minutes') = DATE_TRUNC('month', NOW())) AS month,
        COUNT(DISTINCT visitor_id) AS total
      FROM visitors`)
    res.json(r.rows[0])
  } catch (err) { res.status(500).json({ error: err.message }) }
})

app.get('/db-test', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()')
    res.json({ time: result.rows[0] })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

app.get('/health', async (req, res) => {
  const status = { ok: true, db: 'unknown', s3: 'unconfigured' }
  try {
    await pool.query('SELECT 1')
    status.db = 'ok'
  } catch (err) {
    status.ok = false
    status.db = err.message
  }
  if (isS3Configured()) {
    try {
      const s3 = await checkS3Health()
      status.s3 = `ok (${s3.bucket} @ ${s3.region})`
    } catch (err) {
      status.ok = false
      status.s3 = err.message
    }
  }
  res.status(status.ok ? 200 : 503).json(status)
})

app.use('/auth', authRoutes)
app.use('/dashboard', dashRoutes)
app.use('/customers', customerRoutes)
app.use('/api/customers', customerRoutes)
app.use('/master', masterRoutes)
app.use('/superadmin', masterRoutes)
app.use('/finance', financeRoutes)
app.use('/leads', leadsRoutes)
app.use('/fraud', fraudRoutes)
app.use('/notifications', notifRoutes)
app.use('/upload/files', filesRoutes)
app.use('/upload', uploadRoutes)
app.use('/files', filesRoutes)
app.use('/api/files', filesRoutes)
app.use('/branch-transfers', branchTransfersRoutes)
app.use('/finance/branch-transfers', branchTransfersRoutes)
app.use('/gallery', galleryRoutes)
app.use('/careers', careersRoutes)
app.use('/customer', customerAuthRoutes)
app.use('/api/kyc', kycRoutes)
app.use('/api/otp', otpRoutes)
app.use('/targets', targetsRouter);
app.use('/assignments', require('./routes/assignments'))
app.use('/collections', require('./routes/collections'))
app.use('/accountant', accountantRoutes)

// Debug: Simple route confirmation
console.log('✅ All routes registered, including /customers/export/excel and /customers/export/pdf')

// Attendance run: node -e "require('./db').query(require('fs').readFileSync('./setup.sql','utf8')).then(()=>process.exit())"

app.listen(PORT, () => console.log(`Server running on port ${PORT}`))
