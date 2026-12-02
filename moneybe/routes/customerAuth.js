const express   = require('express')
const jwt       = require('jsonwebtoken')
const pool      = require('../db')
const redis     = require('../redis')
const axios     = require('axios')
const router    = express.Router()

const SECRET = process.env.JWT_SECRET || 'moneyspot_secret'

const signCustomerToken = (payload) =>
  jwt.sign(payload, SECRET, { expiresIn: '8h' })

// ── Customer login: PAN + phone -> OTP ─────────────────────────
router.post('/login', async (req, res) => {
  const { pan, phone, otp } = req.body
  if (!pan?.trim() || !phone?.trim())
    return res.status(400).json({ error: 'PAN and phone are required' })
  try {
    const r = await pool.query(
      `SELECT * FROM customers WHERE UPPER(pan)=$1 AND phone=$2 AND status='approved'`,
      [pan.trim().toUpperCase(), phone.trim()]
    )
    if (!r.rows.length)
      return res.status(401).json({ error: 'No approved account found with these details' })
    const c = r.rows[0]

    // Step 1: Request OTP
    if (!otp) {
      const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString()
      await redis.setex(`customer_login_otp:${c.id}`, 600, generatedOtp) // valid for 10 minutes

      const authKey = process.env.MSG91_AUTH_KEY;
      const loginTemplateId = process.env.MSG91_TEMPLATE_CUSTOMER_LOGIN;

      if (authKey && loginTemplateId) {
        const formattedPhone = c.phone.startsWith('91') && c.phone.length === 12 ? c.phone : (c.phone.length === 10 ? `91${c.phone}` : c.phone);
        console.log(`[MSG91] Sending Customer Login OTP ${generatedOtp} to ${formattedPhone}`);
        try {
          await axios.post('https://control.msg91.com/api/v5/flow/', {
            template_id: loginTemplateId,
            short_url: "0",
            recipients: [{ mobiles: formattedPhone, num: generatedOtp }]
          }, { headers: { 'authkey': authKey, 'Content-Type': 'application/json' } });
        } catch (smsErr) {
          console.error('Failed to send Customer Login OTP SMS:', smsErr.response?.data || smsErr.message);
        }
      } else {
        console.log(`[STUB] Customer Login OTP for ${c.phone} is ${generatedOtp}`);
      }
      return res.json({ step: 2, message: 'OTP sent successfully' })
    }

    // Step 2: Verify OTP
    const storedOtp = await redis.get(`customer_login_otp:${c.id}`)
    if (!storedOtp || String(otp).trim() !== String(storedOtp).trim()) {
      return res.status(400).json({ error: 'Invalid or expired OTP' })
    }
    await redis.del(`customer_login_otp:${c.id}`)

    const token = signCustomerToken({ id: c.id, name: c.name, pan: c.pan, phone: c.phone, is_customer: true })
    await redis.setex(`customer_session:${c.id}`, 28800, JSON.stringify({ id: c.id, name: c.name }))
    res.json({ message: 'Login successful', token, customer: { id: c.id, name: c.name, pan: c.pan, phone: c.phone, email: c.email, branch: c.branch } })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Customer auth middleware ──────────────────────────────────
const customerAuth = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(401).json({ error: 'No token provided' })
  try {
    const blacklisted = await redis.get(`blacklist:${token}`)
    if (blacklisted) return res.status(401).json({ error: 'Token expired' })
    const decoded = jwt.verify(token, SECRET)
    if (!decoded.is_customer) return res.status(403).json({ error: 'Access denied' })
    req.customer = decoded
    next()
  } catch { res.status(401).json({ error: 'Invalid or expired token' }) }
}

// ── Get customer profile ──────────────────────────────────────
router.get('/profile', customerAuth, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT c.id, c.name, c.email, c.phone, c.pan, c.aadhar, c.acc_number, c.account_number, c.ifsc_code, c.branch, c.address,
              c.aadhar_img_url, c.pan_img_url, c.card_front_img_url, c.status, c.created_at, c.dob, c.father_name,
              c.profile_image_url, c.aadhar_linked_mobile, c.cibil_score, c.pan_verified, c.aadhar_verified, c.bank_verified,
              u1.name as added_by_name, u2.name as reviewed_by_name, c.reviewed_at
       FROM customers c
       LEFT JOIN users u1 ON c.added_by = u1.id
       LEFT JOIN users u2 ON c.reviewed_by = u2.id
       WHERE c.id=$1`, [req.customer.id]
    )
    if (!r.rows.length) return res.status(404).json({ error: 'Customer not found' })
    res.json(r.rows[0])
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Get customer dashboard overview (pending dues, cards, recent txns) ───
router.get('/overview', customerAuth, async (req, res) => {
  try {
    const custId = req.customer.id;
    const phone = req.customer.phone;

    const [cardsR, pendingR, dueTxnsR] = await Promise.all([
      // Saved cards
      pool.query('SELECT * FROM customer_cards WHERE customer_id = $1 ORDER BY created_at DESC', [custId]),
      // Pending balance
      pool.query(`
        SELECT id, pending_amount, total_paid, (pending_amount - COALESCE(total_paid, 0)) as remaining_amount,
               reason, status, priority, created_at, EXTRACT(DAY FROM (CURRENT_TIMESTAMP - created_at)) as age_days
        FROM pending_payments
        WHERE (customer_id = $1 OR cust_mobile = $2) AND status != 'Cleared'
        ORDER BY created_at DESC
      `, [custId, phone]),
      // Upcoming dues from transactions
      pool.query(`
        SELECT id, service_type, amount, bill_amount, bill_remaining, bill_due_date, card_bank, card_last4, created_at
        FROM transactions
        WHERE customer_id = $1 AND bill_due_date IS NOT NULL
        ORDER BY bill_due_date ASC LIMIT 5
      `, [custId])
    ]);

    const totalPending = pendingR.rows.reduce((sum, p) => sum + parseFloat(p.remaining_amount || 0), 0);

    res.json({
      cards: cardsR.rows,
      pending: {
        total_remaining: totalPending,
        count: pendingR.rows.length,
        items: pendingR.rows
      },
      upcoming_dues: dueTxnsR.rows
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Check/Refresh CIBIL Score ─────────────────────────────────
router.post('/check-cibil', customerAuth, async (req, res) => {
  try {
    const r = await pool.query(`SELECT name, phone, pan, cibil_score FROM customers WHERE id=$1`, [req.customer.id])
    if (!r.rows.length) {
      return res.status(404).json({ error: 'Customer not found in database' })
    }
    
    let { name, phone, pan, cibil_score } = r.rows[0]
    
    if (cibil_score) {
      return res.json({ success: true, score: cibil_score, existing: true })
    }

    if (!pan || !phone) {
      return res.status(400).json({ success: false, error: 'PAN and Phone number are required to fetch CIBIL score.' })
    }
    
    // Call IDTO API directly using axios
    const axios = require('axios')
    const IDTO_BASE_URL = process.env.IDTO_BASE_URL || 'https://prod.idto.ai'
    const IDTO_CLIENT_ID = process.env.IDTO_CLIENT_ID
    const IDTO_API_KEY = process.env.IDTO_API_KEY

    try {
      const response = await axios.post(`${IDTO_BASE_URL}/verify/credit_report`, {
        name: name || 'Customer',
        mobile: phone.trim(),
        pan: pan.trim().toUpperCase(),
        user_consent: true
      }, {
        headers: {
          'x-client-id': IDTO_CLIENT_ID,
          'x-api-key': IDTO_API_KEY,
          'Content-Type': 'application/json'
        },
        timeout: 15000
      })

      const d = response.data
      const bureauScore = d?.result?.credit_score || d?.result?.credit_report?.SCORE?.BureauScore

      if (bureauScore && parseInt(bureauScore, 10) > 0) {
        cibil_score = parseInt(bureauScore, 10)
        await pool.query(`UPDATE customers SET cibil_score = $1 WHERE id = $2`, [cibil_score, req.customer.id])
        return res.json({ success: true, score: cibil_score, existing: false })
      }

      if (d?.message && d?.message.includes('No credit report found')) {
        return res.status(404).json({ success: false, error: 'No bureau credit history found for this PAN. A default score of 750 has been estimated.', score: 750 })
      }
    } catch (apiErr) {
      console.error('[IDTO CIBIL API ERROR]:', apiErr.response?.data || apiErr.message)
    }
    
    return res.status(400).json({ success: false, error: 'Could not fetch CIBIL score. Please check your PAN details or contact your branch manager.' })
    
  } catch (err) {
    console.error('[DEBUG] Check CIBIL Error:', err)
    res.status(500).json({ error: err.message })
  }
})

// ── Get customer transactions ─────────────────────────────────
router.get('/transactions', customerAuth, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT t.id, t.platform, t.bill_platform, t.bank, t.card,
              COALESCE(t.card_bank, cc.bank_name, t.bank) AS card_bank,
              COALESCE(t.card_last4, cc.last_4_digits) AS card_last4,
              t.service_type, t.amount, t.profit, t.commission_pct,
              t.charges_pct, t.charges_amount, t.settled_amount,
              t.cust_name, t.cust_pan, t.cust_mobile, t.cust_aadhar,
              t.payment_mode, t.note, t.created_at,
              u.name AS employee_name, u.branch
       FROM transactions t
       LEFT JOIN users u ON t.employee_id = u.id
       LEFT JOIN customer_cards cc ON t.customer_card_id = cc.id
       WHERE t.customer_id=$1
       ORDER BY t.created_at DESC`,
      [req.customer.id]
    )
    res.json(r.rows)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Get coins balance ────────────────────────────────────────
router.get('/coins', customerAuth, async (req, res) => {
  try {
    const r = await pool.query('SELECT coins, coins_redeemed FROM customers WHERE id=$1', [req.customer.id])
    res.json(r.rows[0])
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Redeem coins (100 coins = ₹1 discount) ───────────────────
router.post('/coins/redeem', customerAuth, async (req, res) => {
  const { amount } = req.body  // coins to redeem
  if (!amount || amount < 100) return res.status(400).json({ error: "Minimum 100 coins required to redeem" })
  try {
    const r = await pool.query('SELECT coins FROM customers WHERE id=$1', [req.customer.id])
    const current = r.rows[0]?.coins || 0
    if (current < amount) return res.status(400).json({ error: `Insufficient coins. You have ${current} coins.` })
    const redeemable = Math.floor(amount / 100) * 100  // round to nearest 100
    const discount   = redeemable / 100               // 1 per 100 coins
    await pool.query(
      'UPDATE customers SET coins = coins - $1, coins_redeemed = coins_redeemed + $1 WHERE id=$2',
      [redeemable, req.customer.id]
    )
    res.json({ message: `Redeemed ${redeemable} coins for ₹${discount} discount!`, coinsUsed: redeemable, discount, remaining: current - redeemable })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Check pending redeem request status ────────────────────
router.get('/coins/redeem-status', customerAuth, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id FROM coin_redeem_requests WHERE customer_id=$1 AND status='pending' LIMIT 1`,
      [req.customer.id]
    )
    res.json({ hasPending: r.rows.length > 0 })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Get redeem request history ───────────────────────────────
router.get('/coins/redeem-history', customerAuth, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, coins, current_balance, status, created_at, actioned_at
       FROM coin_redeem_requests WHERE customer_id=$1 ORDER BY created_at DESC`,
      [req.customer.id]
    )
    res.json(r.rows)
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Submit redeem request (pending superadmin approval) ────────
router.post('/coins/redeem-request', customerAuth, async (req, res) => {
  const { coins } = req.body
  const amount = parseInt(coins)
  if (!amount || amount < 10000) return res.status(400).json({ error: 'Minimum 10,000 coins required' })
  try {
    const existing = await pool.query(
      `SELECT id FROM coin_redeem_requests WHERE customer_id=$1 AND status='pending' LIMIT 1`,
      [req.customer.id]
    )
    if (existing.rows.length) return res.status(400).json({ error: 'You already have a pending redemption request. Please wait for superadmin approval.' })
    const r = await pool.query('SELECT coins, branch FROM customers WHERE id=$1', [req.customer.id])
    const { coins: balance, branch } = r.rows[0] || {}
    if ((balance || 0) < amount) return res.status(400).json({ error: `Insufficient coins. You have ${balance || 0} coins.` })
    await pool.query(
      `INSERT INTO coin_redeem_requests (customer_id, coins, current_balance, branch, status)
       VALUES ($1,$2,$3,$4,'pending')`,
      [req.customer.id, amount, balance, branch]
    )
    res.json({ message: 'Redemption request submitted! Awaiting superadmin approval.' })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

// ── Logout ────────────────────────────────────────────────────
router.post('/logout', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(400).json({ error: 'No token' })
  try {
    await redis.setex(`blacklist:${token}`, 28800, '1')
    res.json({ message: 'Logged out' })
  } catch (err) { res.status(500).json({ error: err.message }) }
})

module.exports = { router, customerAuth }
