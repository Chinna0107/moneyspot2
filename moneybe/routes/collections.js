const express = require('express');
const pool = require('../db');
const { authMiddleware } = require('../middleware/auth');
const router = express.Router();

// Helper to log audit
const logAudit = async (client, paymentId, action, oldVal, newVal, userId) => {
  await client.query(
    'INSERT INTO pending_audit_logs (pending_payment_id, action, old_value, new_value, user_id) VALUES ($1, $2, $3, $4, $5)',
    [paymentId, action, oldVal, newVal, userId]
  );
};

// 1. Fetch Summary Stats for Top Cards
router.get('/summary', authMiddleware, async (req, res) => {
  try {
    const u = await pool.query('SELECT branch, is_superadmin, is_admin FROM users WHERE id=$1', [req.user.id]);
    const user = u.rows[0];
    
    let branchFilter = '';
    let params = [];
    if (!user.is_superadmin && user.branch) {
      branchFilter = 'AND branch = $1';
      params.push(user.branch);
    }
    
    // Total Outstanding, Count, etc.
    const statsQuery = `
      SELECT 
        COUNT(*) as total_entries,
        COUNT(DISTINCT customer_id) as total_customers,
        COALESCE(SUM(pending_amount - total_paid), 0) as total_outstanding,
        COUNT(CASE WHEN status != 'Cleared' AND EXTRACT(DAY FROM (CURRENT_TIMESTAMP - created_at)) >= 30 THEN 1 END) as overdue_30_count,
        COALESCE(SUM(CASE WHEN status != 'Cleared' AND EXTRACT(DAY FROM (CURRENT_TIMESTAMP - created_at)) >= 30 THEN pending_amount - total_paid ELSE 0 END), 0) as overdue_30_amount
      FROM pending_payments 
      WHERE status != 'Cleared' ${branchFilter}
    `;
    
    // Follow-ups due today
    const followupQuery = `
      SELECT COUNT(*) as followups_today 
      FROM pending_payments 
      WHERE status != 'Cleared' AND next_follow_up_date::date = CURRENT_DATE
      ${branchFilter}
    `;

    // Recovered this month
    const recoveredQuery = `
      SELECT COALESCE(SUM(amount), 0) as recovered_month 
      FROM payment_recoveries pr
      JOIN pending_payments pp ON pr.pending_payment_id = pp.id
      WHERE EXTRACT(MONTH FROM pr.payment_date) = EXTRACT(MONTH FROM CURRENT_DATE)
      AND EXTRACT(YEAR FROM pr.payment_date) = EXTRACT(YEAR FROM CURRENT_DATE)
      ${user.is_superadmin ? '' : `AND pp.branch = $1`}
    `;
    
    // Ageing Buckets
    const ageingQuery = `
      SELECT 
        CASE 
          WHEN age_days <= 7 THEN '0-7 Days'
          WHEN age_days <= 15 THEN '8-15 Days'
          WHEN age_days <= 30 THEN '16-30 Days'
          ELSE '30+ Days'
        END as bucket,
        COUNT(*) as count,
        COALESCE(SUM(pending_amount - total_paid), 0) as amount
      FROM (
        SELECT id, pending_amount, total_paid, EXTRACT(DAY FROM (CURRENT_TIMESTAMP - created_at)) as age_days
        FROM pending_payments
        WHERE status != 'Cleared' ${branchFilter}
      ) t
      GROUP BY bucket
    `;

    const [stats, followups, recovered, ageing] = await Promise.all([
      pool.query(statsQuery, params),
      pool.query(followupQuery, params),
      pool.query(recoveredQuery, params),
      pool.query(ageingQuery, params)
    ]);

    res.json({
      summary: {
        ...stats.rows[0],
        followups_today: followups.rows[0].followups_today,
        recovered_month: recovered.rows[0].recovered_month
      },
      ageing: ageing.rows
    });

  } catch (err) {
    console.error('Error fetching collection summary:', err);
    res.status(500).json({ error: 'Server error' });
  }
});


// Lightweight: fetch pending balance for a specific customer (by customer_id or mobile)
router.get('/customer-balance', authMiddleware, async (req, res) => {
  try {
    const { customer_id, cust_mobile } = req.query;
    if (!customer_id && !cust_mobile) return res.json({ pending_count: 0, total_remaining: 0, entries: [] });

    let where = "WHERE status != 'Cleared'";
    const params = [];
    if (customer_id && cust_mobile) {
      params.push(customer_id, cust_mobile);
      where += ` AND (customer_id = $1 OR cust_mobile = $2)`;
    } else if (customer_id) {
      params.push(customer_id);
      where += ` AND customer_id = $1`;
    } else if (cust_mobile) {
      params.push(cust_mobile);
      where += ` AND cust_mobile = $1`;
    }

    const r = await pool.query(`
      SELECT id, cust_name, cust_mobile, branch, reason, pending_amount, total_paid,
        (pending_amount - COALESCE(total_paid, 0)) as remaining_amount,
        status, priority, is_vip, created_at,
        EXTRACT(DAY FROM (CURRENT_TIMESTAMP - created_at)) as age_days
      FROM pending_payments ${where}
      ORDER BY created_at DESC
    `, params);

    const total_remaining = r.rows.reduce((s, row) => s + parseFloat(row.remaining_amount || 0), 0);
    res.json({ pending_count: r.rows.length, total_remaining, entries: r.rows });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// 2. Fetch Pending Payments List
router.get('/', authMiddleware, async (req, res) => {
  try {
    const u = await pool.query('SELECT branch, is_superadmin FROM users WHERE id=$1', [req.user.id]);
    const user = u.rows[0];
    
    let query = `
      SELECT *, 
        (pending_amount - COALESCE(total_paid, 0)) as remaining_amount,
        EXTRACT(DAY FROM (CURRENT_TIMESTAMP - created_at)) as age_days
      FROM pending_payments 
      WHERE 1=1
    `;
    let params = [];
    
    if (!user.is_superadmin && user.branch) {
      params.push(user.branch);
      query += ` AND branch = $${params.length}`;
    }
    
    query += ' ORDER BY created_at DESC';
    
    const r = await pool.query(query, params);
    res.json(r.rows);
  } catch (err) {
    console.error('Error fetching collections:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// 3. Create a new pending payment
router.post('/', authMiddleware, async (req, res) => {
  const { customer_id, cust_name, cust_mobile, pending_amount, reason, card_number, is_vip, priority, customer_tier, created_at } = req.body;
  try {
    const u = await pool.query('SELECT branch FROM users WHERE id=$1', [req.user.id]);
    const branch = u.rows[0]?.branch || '';
    
    // Allow custom entry date if provided, otherwise default to NOW()
    const entryDate = created_at ? new Date(created_at) : new Date();
    
    const r = await pool.query(
      `INSERT INTO pending_payments (branch, employee_id, customer_id, cust_name, cust_mobile, pending_amount, reason, card_number, status, is_vip, priority, customer_tier, created_at) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pending', $9, $10, $11, $12) RETURNING *`,
      [branch, req.user.id, customer_id || null, cust_name, cust_mobile, pending_amount, reason, card_number, is_vip || false, priority || 'P4', customer_tier, entryDate]
    );
    
    // We pass null for client since this isn't in a transaction block
    const client = await pool.connect();
    await logAudit(client, r.rows[0].id, 'Created Pending Payment', null, `Amount: ${pending_amount}`, req.user.id);
    client.release();
    
    res.status(201).json(r.rows[0]);
  } catch (err) {
    console.error('POST /collections error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// 4. Record a payment
router.post('/:id/pay', authMiddleware, async (req, res) => {
  const { amount, payment_mode, reference_note } = req.body;
  const paymentId = req.params.id;
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');
    
    // Get current record
    const p = await client.query('SELECT pending_amount, total_paid, status FROM pending_payments WHERE id = $1 FOR UPDATE', [paymentId]);
    if (p.rows.length === 0) throw new Error('Not found');
    const record = p.rows[0];
    
    const newTotalPaid = Number(record.total_paid) + Number(amount);
    const remaining = Number(record.pending_amount) - newTotalPaid;
    
    let newStatus = record.status;
    if (remaining <= 0) {
      newStatus = 'Cleared';
    } else if (newStatus === 'Pending') {
      newStatus = 'Partially Paid';
    }
    
    // Insert recovery
    await client.query(
      'INSERT INTO payment_recoveries (pending_payment_id, amount, payment_mode, reference_note, added_by) VALUES ($1, $2, $3, $4, $5)',
      [paymentId, amount, payment_mode, reference_note, req.user.id]
    );
    
    // Update main record
    await client.query(
      'UPDATE pending_payments SET total_paid = $1, status = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
      [newTotalPaid, newStatus, paymentId]
    );
    
    await logAudit(client, paymentId, 'Added Payment', null, `Paid: ${amount}, Remaining: ${remaining}`, req.user.id);
    
    await client.query('COMMIT');
    res.json({ message: 'Payment recorded successfully', remaining, newStatus });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /collections/:id/pay error:', err);
    res.status(500).json({ error: err.message || 'Server error' });
  } finally {
    client.release();
  }
});

// 5. Add a follow-up
router.post('/:id/follow-up', authMiddleware, async (req, res) => {
  const { contact_mode, customer_response, next_follow_up_date } = req.body;
  const paymentId = req.params.id;
  
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    await client.query(
      'INSERT INTO follow_up_logs (pending_payment_id, contact_mode, customer_response, next_follow_up_date, handled_by) VALUES ($1, $2, $3, $4, $5)',
      [paymentId, contact_mode, customer_response, next_follow_up_date || null, req.user.id]
    );
    
    if (next_follow_up_date) {
      await client.query(
        'UPDATE pending_payments SET next_follow_up_date = $1, status = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3 AND status != $4',
        [next_follow_up_date, 'Follow-up Required', paymentId, 'Cleared']
      );
    }
    
    await logAudit(client, paymentId, 'Added Follow-up', null, `Mode: ${contact_mode}, Next: ${next_follow_up_date || 'None'}`, req.user.id);
    
    await client.query('COMMIT');
    res.json({ message: 'Follow-up logged successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /collections/:id/follow-up error:', err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// 5b. Add pending amount
router.post('/:id/add-amount', authMiddleware, async (req, res) => {
  const { amount, note } = req.body;
  const paymentId = req.params.id;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    const r = await client.query(
      `UPDATE pending_payments 
       SET pending_amount = pending_amount + $1,
           status = CASE WHEN status = 'Cleared' THEN 'Partial' ELSE status END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 RETURNING *`,
      [amount, paymentId]
    );

    if (r.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Pending payment not found' });
    }

    await client.query(
      'INSERT INTO follow_up_logs (pending_payment_id, contact_mode, customer_response, handled_by) VALUES ($1, $2, $3, $4)',
      [paymentId, 'System', `Manually added additional pending amount: ₹${amount}. Note: ${note || 'None'}`, req.user.id]
    );
    
    await logAudit(client, paymentId, 'Added Pending Amount', null, `Amount Added: ₹${amount}, Note: ${note}`, req.user.id);
    
    await client.query('COMMIT');
    res.json({ message: 'Amount added successfully', data: r.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /collections/:id/add-amount error:', err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});
// 6. Set Promise to Pay (PTP)
router.post('/:id/ptp', authMiddleware, async (req, res) => {
  const { ptp_date, ptp_amount, note } = req.body;
  const paymentId = req.params.id;
  
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    await client.query(
      'UPDATE pending_payments SET ptp_date = $1, ptp_amount = $2, status = $3, updated_at = CURRENT_TIMESTAMP WHERE id = $4',
      [ptp_date, ptp_amount, 'Promise to Pay', paymentId]
    );
    
    await client.query(
      'INSERT INTO follow_up_logs (pending_payment_id, contact_mode, customer_response, handled_by) VALUES ($1, $2, $3, $4)',
      [paymentId, 'System', `PTP Set for ${ptp_date}: ₹${ptp_amount} - ${note}`, req.user.id]
    );
    
    await logAudit(client, paymentId, 'Set PTP', null, `Date: ${ptp_date}, Amount: ${ptp_amount}`, req.user.id);
    
    await client.query('COMMIT');
    res.json({ message: 'PTP set successfully' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /collections/:id/ptp error:', err);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// 7. Get Customer 360 Detail
router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const paymentId = req.params.id;
    
    const p = await pool.query(`
      SELECT *, (pending_amount - COALESCE(total_paid, 0)) as remaining_amount, EXTRACT(DAY FROM (CURRENT_TIMESTAMP - created_at)) as age_days
      FROM pending_payments WHERE id = $1
    `, [paymentId]);
    
    if (p.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    
    const recoveries = await pool.query('SELECT p.*, u.name as added_by_name FROM payment_recoveries p LEFT JOIN users u ON p.added_by = u.id WHERE pending_payment_id = $1 ORDER BY payment_date DESC', [paymentId]);
    const followups = await pool.query('SELECT f.*, u.name as handled_by_name FROM follow_up_logs f LEFT JOIN users u ON f.handled_by = u.id WHERE pending_payment_id = $1 ORDER BY created_at DESC', [paymentId]);
    const audit = await pool.query('SELECT a.*, u.name as user_name FROM pending_audit_logs a LEFT JOIN users u ON a.user_id = u.id WHERE pending_payment_id = $1 ORDER BY created_at DESC', [paymentId]);

    res.json({
      ...p.rows[0],
      recoveries: recoveries.rows,
      followups: followups.rows,
      audit: audit.rows
    });
  } catch (err) {
    console.error('GET /collections/:id error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
