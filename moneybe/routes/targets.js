const express = require('express');
const router = express.Router();
const pool = require('../db');
const { authMiddleware, requireRole } = require('../middleware/auth');

// Format date as YYYY-MM-DD
const formatDate = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Superadmin: Get ALL targets across all branches for a given month/year
router.get('/all', authMiddleware, requireRole('is_superadmin'), async (req, res) => {
  try {
    const { month, year } = req.query;
    if (!month || !year) return res.status(400).json({ error: 'Month and year are required' });

    const q = `
      SELECT 
        et.id, et.user_id, et.branch, et.month, et.year,
        et.daily_target, et.weekly_target, et.target_amount as monthly_target,
        et.updated_at,
        u.name as employee_name
      FROM employee_targets et
      JOIN users u ON u.id = et.user_id
      WHERE et.month::integer = $1::integer AND et.year::integer = $2::integer
      ORDER BY et.branch ASC, u.name ASC
    `;
    const { rows } = await pool.query(q, [month, year]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin & Superadmin: Get targets for an employee in a specific month
router.get('/', authMiddleware, requireRole('is_admin', 'is_superadmin'), async (req, res) => {
  try {
    const { user_id, month, year } = req.query;
    if (!user_id || !month || !year) return res.status(400).json({ error: 'Missing user_id, month, or year' });

    const q = `
      SELECT daily_target, weekly_target, target_amount as monthly_target 
      FROM employee_targets 
      WHERE user_id = $1 AND month = $2 AND year = $3
    `;
    const { rows } = await pool.query(q, [user_id, month, year]);
    
    if (rows.length === 0) {
      return res.json({ daily_target: 0, weekly_target: 0, monthly_target: 0 });
    }
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin & Superadmin: Set targets for an employee
router.post('/', authMiddleware, requireRole('is_admin', 'is_superadmin'), async (req, res) => {
  try {
    const { user_id, month, year, daily_target, weekly_target, monthly_target } = req.body;
    if (!user_id || !month || !year) return res.status(400).json({ error: 'Missing user_id, month, or year' });

    // Validate employee belongs to admin's branch (if admin)
    if (req.user.is_admin && !req.user.is_superadmin) {
      const uCheck = await pool.query('SELECT branch FROM users WHERE id=$1 AND is_employee=true', [user_id]);
      if (!uCheck.rows.length || uCheck.rows[0].branch !== req.user.branch) {
        return res.status(403).json({ error: 'User does not exist or belongs to another branch' });
      }
    } else if (req.user.is_superadmin) {
      const uCheck = await pool.query('SELECT branch FROM users WHERE id=$1 AND is_employee=true', [user_id]);
      if (!uCheck.rows.length) return res.status(404).json({ error: 'Employee not found' });
    }

    // Branch of the user being assigned
    const userBranchRes = await pool.query('SELECT branch FROM users WHERE id=$1', [user_id]);
    const userBranch = userBranchRes.rows[0].branch || req.user.branch;

    const dTarget = parseFloat(daily_target || 0);
    const wTarget = parseFloat(weekly_target || 0);
    const mTarget = parseFloat(monthly_target || 0);

    const q = `
      INSERT INTO employee_targets (user_id, branch, month, year, daily_target, weekly_target, target_amount, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      ON CONFLICT (user_id, month, year) 
      DO UPDATE SET daily_target = $5, weekly_target = $6, target_amount = $7, updated_at = NOW()
      RETURNING *
    `;
    const { rows } = await pool.query(q, [user_id, userBranch, month, year, dTarget, wTarget, mTarget]);
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Evaluate targets for a specific date and award coins automatically
router.post('/evaluate', authMiddleware, requireRole('is_admin', 'is_superadmin'), async (req, res) => {
  const client = await pool.connect();
  try {
    const { user_id, date } = req.body; // date in YYYY-MM-DD
    if (!user_id || !date) return res.status(400).json({ error: 'Missing user_id or date' });

    const evalDate = new Date(date);
    const month = evalDate.getMonth() + 1;
    const year = evalDate.getFullYear();

    // 1. Get Employee Targets
    const targetQ = `SELECT daily_target, weekly_target, target_amount as monthly_target FROM employee_targets WHERE user_id = $1 AND month = $2 AND year = $3`;
    const targetRes = await client.query(targetQ, [user_id, month, year]);
    const targets = targetRes.rows.length ? targetRes.rows[0] : { daily_target: 0, weekly_target: 0, monthly_target: 0 };
    
    // Convert to numbers
    const dailyTarget = Number(targets.daily_target);
    const weeklyTarget = Number(targets.weekly_target);
    const monthlyTarget = Number(targets.monthly_target);

    // 2. Calculate Transactions
    // Daily
    const dailyQ = `SELECT COALESCE(SUM(amount), 0) as total FROM transactions WHERE employee_id = $1 AND DATE(created_at) = $2::date`;
    const dailyRes = await client.query(dailyQ, [user_id, date]);
    const dailyAchieved = Number(dailyRes.rows[0].total);

    // Weekly (ISO week: Monday to Sunday)
    const weeklyQ = `
      SELECT COALESCE(SUM(amount), 0) as total 
      FROM transactions 
      WHERE employee_id = $1 AND date_trunc('week', created_at) = date_trunc('week', $2::date)
    `;
    const weeklyRes = await client.query(weeklyQ, [user_id, date]);
    const weeklyAchieved = Number(weeklyRes.rows[0].total);

    // Monthly
    const monthlyQ = `
      SELECT COALESCE(SUM(amount), 0) as total 
      FROM transactions 
      WHERE employee_id = $1 AND EXTRACT(MONTH FROM created_at) = $2 AND EXTRACT(YEAR FROM created_at) = $3
    `;
    const monthlyRes = await client.query(monthlyQ, [user_id, month, year]);
    const monthlyAchieved = Number(monthlyRes.rows[0].total);

    // 3. Evaluate and Award Coins Automatically
    const rewards = [];
    let coinsToAdd = 0;

    await client.query('BEGIN');

    const checkAndAward = async (type, achieved, target, coins, remarkStr) => {
      if (target > 0 && achieved >= target) {
        // Check if already awarded
        const checkQ = `SELECT id FROM coin_transactions WHERE user_id = $1 AND remarks = $2 AND type = 'earn'`;
        const checkRes = await client.query(checkQ, [user_id, remarkStr]);
        if (!checkRes.rows.length) {
          // Award coins
          const insertQ = `INSERT INTO coin_transactions (user_id, coins, type, remarks) VALUES ($1, $2, 'earn', $3)`;
          await client.query(insertQ, [user_id, coins, remarkStr]);
          coinsToAdd += coins;
          rewards.push({ type, coins, remarkStr });
        }
      }
    };

    // Daily reward marker: TARGET_DAILY_YYYY-MM-DD
    await checkAndAward('daily', dailyAchieved, dailyTarget, 1000, `TARGET_DAILY_${date}`);

    // Weekly reward marker: TARGET_WEEKLY_YYYY-MM-DD (use start of week date)
    const weekStartRes = await client.query(`SELECT date_trunc('week', $1::date)::date as week_start`, [date]);
    const weekStart = weekStartRes.rows[0].week_start;
    const weekStr = formatDate(weekStart); // e.g. 2026-09-01
    await checkAndAward('weekly', weeklyAchieved, weeklyTarget, 3000, `TARGET_WEEKLY_${weekStr}`);

    // Monthly reward marker: TARGET_MONTHLY_YYYY-MM
    const monthStr = `${year}-${String(month).padStart(2, '0')}`;
    await checkAndAward('monthly', monthlyAchieved, monthlyTarget, 5000, `TARGET_MONTHLY_${monthStr}`);

    if (coinsToAdd > 0) {
      await client.query(`UPDATE users SET coins = COALESCE(coins, 0) + $1 WHERE id = $2`, [coinsToAdd, user_id]);
    }

    // 4. Fetch the day's transactions for display
    const txnQ = `
      SELECT id, cust_name, amount, platform, created_at
      FROM transactions 
      WHERE employee_id = $1 AND DATE(created_at) = $2::date
      ORDER BY created_at DESC
    `;
    const txnRes = await client.query(txnQ, [user_id, date]);

    await client.query('COMMIT');

    res.json({
      daily: { target: dailyTarget, achieved: dailyAchieved },
      weekly: { target: weeklyTarget, achieved: weeklyAchieved },
      monthly: { target: monthlyTarget, achieved: monthlyAchieved },
      transactions: txnRes.rows,
      rewards_just_awarded: rewards
    });

  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

module.exports = router;
