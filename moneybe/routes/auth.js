const express            = require('express')
const bcrypt             = require('bcrypt')
const pool               = require('../db')
const redis              = require('../redis')
const axios              = require('axios')
const { signToken }      = require('../middleware/auth')
const router             = express.Router()

// ── EMPLOYEE login (Step 1: email + password) ───
router.post('/employee/login', async (req, res) => {
  const { email, password } = req.body
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' })
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email=$1 AND is_employee=TRUE AND is_active=TRUE`, [email]
    )
    if (!result.rows.length) return res.status(401).json({ error: 'Invalid credentials' })
    const user = result.rows[0]

    if (!user.password_hash) return res.status(401).json({ error: 'Password not set for this user' })
    const validPass = await bcrypt.compare(password, user.password_hash)
    if (!validPass) return res.status(401).json({ error: 'Invalid credentials' })

    res.json({ step: 2, message: 'Credentials verified' })
  } catch (err) { console.error('employee/login error:', err.message, err.stack); res.status(500).json({ error: err.message }) }
})

// ── EMPLOYEE verify-mpin (Step 2: mpin -> sends OTP) ──
router.post('/employee/verify-mpin', async (req, res) => {
  const { email, mpin } = req.body
  if (!email || !mpin) return res.status(400).json({ error: 'Email and MPIN required' })
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email=$1 AND is_employee=TRUE AND is_active=TRUE`, [email]
    )
    if (!result.rows.length) return res.status(401).json({ error: 'Employee not found' })
    const user = result.rows[0]

    const valid = await bcrypt.compare(mpin, user.mpin_hash)
    if (!valid) return res.status(401).json({ error: 'Invalid MPIN' })

    const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString()
    await redis.setex(`employee_login_otp:${user.id}`, 600, generatedOtp) // valid for 10 minutes

    const authKey = process.env.MSG91_AUTH_KEY;
    const loginTemplateId = process.env.MSG91_TEMPLATE_EMPLOYEE_LOGIN;

    if (authKey && loginTemplateId && user.mobile) {
      const formattedPhone = user.mobile.startsWith('91') && user.mobile.length === 12 ? user.mobile : (user.mobile.length === 10 ? `91${user.mobile}` : user.mobile);
      console.log(`[MSG91] Sending Employee Login OTP ${generatedOtp} to ${formattedPhone}`);
      try {
        await axios.post('https://control.msg91.com/api/v5/flow/', {
          template_id: loginTemplateId,
          short_url: "0",
          recipients: [{ mobiles: formattedPhone, num: generatedOtp }]
        }, { headers: { 'authkey': authKey, 'Content-Type': 'application/json' } });
      } catch (smsErr) {
        console.error('Failed to send Employee Login OTP SMS:', smsErr.response?.data || smsErr.message);
      }
    } else {
      console.log(`[STUB] Employee Login OTP for ${user.email} is ${generatedOtp}`);
    }

    res.json({ step: 3, message: 'OTP sent successfully' })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── EMPLOYEE verify-otp (Step 3) ──
router.post('/employee/verify-otp', async (req, res) => {
  const { email, otp } = req.body
  if (!email || !otp) return res.status(400).json({ error: 'Email and OTP required' })
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email=$1 AND is_employee=TRUE AND is_active=TRUE`, [email]
    )
    if (!result.rows.length) return res.status(401).json({ error: 'Employee not found' })
    const user = result.rows[0]
    
    const storedOtp = await redis.get(`employee_login_otp:${user.id}`)
    if (!storedOtp || String(otp).trim() !== String(storedOtp).trim()) {
      return res.status(401).json({ error: 'Invalid or expired OTP' })
    }
    await redis.del(`employee_login_otp:${user.id}`)

    const today = new Date().toISOString().split('T')[0]
    const attR  = await pool.query(
      'SELECT check_in, check_out FROM attendance WHERE user_id=$1 AND date=$2',
      [user.id, today]
    )
    if (attR.rows.length && attR.rows[0].check_in && attR.rows[0].check_out) {
      return res.status(403).json({
        error: `Attendance completed for today (In: ${attR.rows[0].check_in}, Out: ${attR.rows[0].check_out}). Login not allowed again today.`
      })
    }

    const { id, name, email: userEmail, is_admin, is_superadmin, branch, permissions } = user
    const token = signToken({ id, name, email: userEmail, is_employee: true, is_admin, is_superadmin, branch, permissions })
    try { await redis.setex(`session:${id}`, 28800, JSON.stringify({ id, name, email: userEmail, is_admin, is_superadmin, branch, permissions })) } catch (_) {}
    res.json({ message: 'Login successful', token, user: { id, name, email: userEmail, is_admin, is_superadmin, branch, permissions } })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── ACCOUNTANT login (Step 1: email + password) ───
router.post('/accountant/login', async (req, res) => {
  const { email, password } = req.body
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' })
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email=$1 AND is_accountant=TRUE AND is_active=TRUE`, [email]
    )
    if (!result.rows.length) return res.status(401).json({ error: 'Invalid credentials' })
    const user = result.rows[0]

    if (!user.password_hash) return res.status(401).json({ error: 'Password not set for this user' })
    const validPass = await bcrypt.compare(password, user.password_hash)
    if (!validPass) return res.status(401).json({ error: 'Invalid credentials' })

    res.json({ step: 2, message: 'Credentials verified' })
  } catch (err) { console.error('accountant/login error:', err.message); res.status(500).json({ error: err.message }) }
})

// ── ACCOUNTANT verify-mpin (Step 2: mpin -> sends OTP) ──
router.post('/accountant/verify-mpin', async (req, res) => {
  const { email, mpin } = req.body
  if (!email || !mpin) return res.status(400).json({ error: 'Email and MPIN required' })
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email=$1 AND is_accountant=TRUE AND is_active=TRUE`, [email]
    )
    if (!result.rows.length) return res.status(401).json({ error: 'Accountant not found' })
    const user = result.rows[0]

    const valid = await bcrypt.compare(mpin, user.mpin_hash)
    if (!valid) return res.status(401).json({ error: 'Invalid MPIN' })

    const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString()
    await redis.setex(`accountant_login_otp:${user.id}`, 600, generatedOtp)

    const authKey = process.env.MSG91_AUTH_KEY;
    const loginTemplateId = process.env.MSG91_TEMPLATE_EMPLOYEE_LOGIN;

    if (authKey && loginTemplateId && user.mobile) {
      const formattedPhone = user.mobile.startsWith('91') && user.mobile.length === 12 ? user.mobile : (user.mobile.length === 10 ? `91${user.mobile}` : user.mobile);
      console.log(`[MSG91] Sending Accountant Login OTP ${generatedOtp} to ${formattedPhone}`);
      try {
        await axios.post('https://control.msg91.com/api/v5/flow/', {
          template_id: loginTemplateId,
          short_url: "0",
          recipients: [{ mobiles: formattedPhone, num: generatedOtp }]
        }, { headers: { 'authkey': authKey, 'Content-Type': 'application/json' } });
      } catch (smsErr) {
        console.error('Failed to send Accountant Login OTP SMS:', smsErr.response?.data || smsErr.message);
      }
    } else {
      console.log(`[STUB] Accountant Login OTP for ${user.email} is ${generatedOtp}`);
    }

    res.json({ step: 3, message: 'OTP sent successfully' })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── ACCOUNTANT verify-otp (Step 3) ──
router.post('/accountant/verify-otp', async (req, res) => {
  const { email, otp } = req.body
  if (!email || !otp) return res.status(400).json({ error: 'Email and OTP required' })
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email=$1 AND is_accountant=TRUE AND is_active=TRUE`, [email]
    )
    if (!result.rows.length) return res.status(401).json({ error: 'Accountant not found' })
    const user = result.rows[0]

    const storedOtp = await redis.get(`accountant_login_otp:${user.id}`)
    if (!storedOtp || String(otp).trim() !== String(storedOtp).trim()) {
      return res.status(401).json({ error: 'Invalid or expired OTP' })
    }
    await redis.del(`accountant_login_otp:${user.id}`)

    const { id, name, email: userEmail, is_admin, is_superadmin, branch, assigned_branches, permissions } = user
    const branches = Array.isArray(assigned_branches) ? assigned_branches : (branch ? branch.split(',').map(b => b.trim()).filter(Boolean) : [])
    const token = signToken({ id, name, email: userEmail, is_accountant: true, is_employee: false, is_admin, is_superadmin, branch, assigned_branches: branches, permissions })
    try { await redis.setex(`session:${id}`, 28800, JSON.stringify({ id, name, email: userEmail, is_accountant: true, is_admin, is_superadmin, branch, assigned_branches: branches, permissions })) } catch (_) {}
    res.json({ message: 'Login successful', token, user: { id, name, email: userEmail, is_accountant: true, is_admin, is_superadmin, branch, assigned_branches: branches, permissions } })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── SUPERADMIN login (Step 1) ───────────────────────────
router.post('/superadmin/login', async (req, res) => {
  const { email, password } = req.body
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' })
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email=$1 AND is_superadmin=TRUE AND is_active=TRUE`, [email]
    )
    if (!result.rows.length) return res.status(401).json({ error: 'Invalid credentials' })
    const user = result.rows[0]

    const validPass = await bcrypt.compare(password, user.password_hash)
    if (!validPass) return res.status(401).json({ error: 'Invalid credentials' })

    res.json({ step: 2, message: 'Credentials verified' })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── SUPERADMIN verify-mpin (Step 2 -> sends OTP) ──────────────────────────
router.post('/superadmin/verify-mpin', async (req, res) => {
  const { email, mpin } = req.body
  if (!email || !mpin) return res.status(400).json({ error: 'Email and MPIN required' })
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email=$1 AND is_superadmin=TRUE AND is_active=TRUE`, [email]
    )
    if (!result.rows.length) return res.status(401).json({ error: 'Admin not found' })
    const user = result.rows[0]
    const valid = await bcrypt.compare(mpin, user.mpin_hash)
    if (!valid) return res.status(401).json({ error: 'Invalid MPIN' })

    const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString()
    await redis.setex(`superadmin_login_otp:${user.id}`, 600, generatedOtp)

    const authKey = process.env.MSG91_AUTH_KEY;
    const loginTemplateId = process.env.MSG91_TEMPLATE_BRANCH_LOGIN;

    if (authKey && loginTemplateId && user.mobile) {
      const formattedPhone = user.mobile.startsWith('91') && user.mobile.length === 12 ? user.mobile : (user.mobile.length === 10 ? `91${user.mobile}` : user.mobile);
      console.log(`[MSG91] Sending Admin Login OTP ${generatedOtp} to ${formattedPhone}`);
      try {
        await axios.post('https://control.msg91.com/api/v5/flow/', {
          template_id: loginTemplateId,
          short_url: "0",
          recipients: [{ mobiles: formattedPhone, num: generatedOtp }]
        }, { headers: { 'authkey': authKey, 'Content-Type': 'application/json' } });
      } catch (smsErr) {
        console.error('Failed to send Admin Login OTP SMS:', smsErr.response?.data || smsErr.message);
      }
    } else {
      console.log(`[STUB] Admin Login OTP for ${user.email} is ${generatedOtp}`);
    }

    res.json({ step: 3, message: 'OTP sent successfully' })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── SUPERADMIN verify-otp (Step 3) ──
router.post('/superadmin/verify-otp', async (req, res) => {
  const { email, otp } = req.body
  if (!email || !otp) return res.status(400).json({ error: 'Email and OTP required' })
  try {
    const result = await pool.query(
      `SELECT * FROM users WHERE email=$1 AND is_superadmin=TRUE AND is_active=TRUE`, [email]
    )
    if (!result.rows.length) return res.status(401).json({ error: 'Admin not found' })
    const user = result.rows[0]
    
    const storedOtp = await redis.get(`superadmin_login_otp:${user.id}`)
    if (!storedOtp || String(otp).trim() !== String(storedOtp).trim()) {
      return res.status(401).json({ error: 'Invalid or expired OTP' })
    }
    await redis.del(`superadmin_login_otp:${user.id}`)

    const { id, name, email: userEmail } = user
    const token = signToken({ id, name, email: userEmail, is_superadmin: true })
    try { await redis.setex(`session:${id}`, 28800, JSON.stringify({ id, name, email: userEmail, is_superadmin: true })) } catch (_) {}
    res.json({ message: 'Login successful', token, user: { id, name, email: userEmail, is_superadmin: true } })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── SUPERADMIN register ───────────────────────────────────────
router.post('/superadmin/register', async (req, res) => {
  const { name, email, password, mpin, secretKey } = req.body
  if (!name || !email || !password || !mpin || !secretKey)
    return res.status(400).json({ error: 'All fields are required' })
  if (secretKey !== process.env.SUPERADMIN_SECRET_KEY)
    return res.status(403).json({ error: 'Invalid secret key' })
  try {
    const passwordHash = await bcrypt.hash(password, 12)
    const mpinHash     = await bcrypt.hash(mpin, 12)
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, mpin_hash, is_superadmin, is_admin, is_employee, is_active)
       VALUES ($1,$2,$3,$4,TRUE,FALSE,FALSE,TRUE) RETURNING id, name, email`,
      [name, email, passwordHash, mpinHash]
    )
    res.status(201).json({ message: 'Super Admin registered successfully', user: result.rows[0] })
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Email already registered' })
    res.status(500).json({ error: err.message })
  }
})

// ── GET me ───────────────────────────────────────────────────
router.get('/me', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(401).json({ error: 'No token' })
  try {
    const jwt    = require('jsonwebtoken')
    const SECRET = process.env.JWT_SECRET || 'moneyspot_secret'
    const decoded = jwt.verify(token, SECRET)
    const r = await pool.query('SELECT id, name, email, mobile, pan, aadhar, branch, assigned_branches, photo_url, role, is_employee, is_accountant, is_admin, is_superadmin, coins, permissions, created_at FROM users WHERE id=$1', [decoded.id])
    if (!r.rows.length) return res.status(404).json({ error: 'User not found' })
    res.json(r.rows[0])
  } catch { res.status(401).json({ error: 'Invalid token' }) }
})

// ── CHANGE PASSWORD ───────────────────────────────────────────
router.patch('/change-password', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(401).json({ error: 'No token' })
  const { current_password, new_password, otp } = req.body
  if (!current_password || !new_password)
    return res.status(400).json({ error: 'Current and new password required' })
  if (new_password.length < 6)
    return res.status(400).json({ error: 'New password must be at least 6 characters' })
  try {
    const jwt    = require('jsonwebtoken')
    const SECRET = process.env.JWT_SECRET || 'moneyspot_secret'
    const decoded = jwt.verify(token, SECRET)
    const r = await pool.query('SELECT password_hash, mobile, email FROM users WHERE id=$1', [decoded.id])
    if (!r.rows.length) return res.status(404).json({ error: 'User not found' })
    const user = r.rows[0]

    const valid = await bcrypt.compare(current_password, user.password_hash)
    if (!valid) return res.status(401).json({ error: 'Current password is incorrect' })

    // Step 1: Send OTP
    if (!otp) {
      const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString()
      await redis.setex(`password_change_otp:${decoded.id}`, 600, generatedOtp)

      const authKey = process.env.MSG91_AUTH_KEY;
      const pwdTemplateId = process.env.MSG91_TEMPLATE_PASSWORD_RESET;

      if (authKey && pwdTemplateId && user.mobile) {
        const formattedPhone = user.mobile.startsWith('91') && user.mobile.length === 12 ? user.mobile : (user.mobile.length === 10 ? `91${user.mobile}` : user.mobile);
        console.log(`[MSG91] Sending Password Reset OTP ${generatedOtp} to ${formattedPhone}`);
        try {
          await axios.post('https://control.msg91.com/api/v5/flow/', {
            template_id: pwdTemplateId,
            short_url: "0",
            recipients: [{ mobiles: formattedPhone, num: generatedOtp }]
          }, { headers: { 'authkey': authKey, 'Content-Type': 'application/json' } });
        } catch (smsErr) {
          console.error('Failed to send Password Reset OTP SMS:', smsErr.response?.data || smsErr.message);
        }
      } else {
        console.log(`[STUB] Password Reset OTP for ${user.email} is ${generatedOtp}`);
      }

      return res.json({ step: 2, message: 'OTP sent successfully' })
    }

    // Step 2: Verify OTP and update password
    const storedOtp = await redis.get(`password_change_otp:${decoded.id}`)
    if (!storedOtp || String(otp).trim() !== String(storedOtp).trim()) {
      return res.status(401).json({ error: 'Invalid or expired OTP' })
    }
    await redis.del(`password_change_otp:${decoded.id}`)

    const newHash = await bcrypt.hash(new_password, 12)
    await pool.query('UPDATE users SET password_hash=$1 WHERE id=$2', [newHash, decoded.id])
    res.json({ message: 'Password changed successfully' })
  } catch (err) { res.status(401).json({ error: err.message || 'Invalid token' }) }
})

// ── LOGOUT ────────────────────────────────────────────────────
router.post('/logout', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(400).json({ error: 'No token provided' })
  try { await redis.setex(`blacklist:${token}`, 28800, '1') } catch (_) {}
  res.json({ message: 'Logged out successfully' })
})

module.exports = router
