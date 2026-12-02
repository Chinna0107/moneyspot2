const pool = require('../db');

const formatDate = (date) => {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Evaluates an employee's daily, weekly, and monthly targets for a specific date.
 * If targets are met and not previously awarded, coins are automatically added.
 */
const evaluateAndAwardTargets = async (user_id, dateStr, awardCoins = true) => {
  const client = await pool.connect();
  try {
    const evalDate = new Date(dateStr);
    const month = evalDate.getMonth() + 1;
    const year = evalDate.getFullYear();

    // 1. Get Employee Targets
    const targetQ = `SELECT daily_target, weekly_target, target_amount as monthly_target FROM employee_targets WHERE user_id = $1 AND month = $2 AND year = $3`;
    const targetRes = await client.query(targetQ, [user_id, month, year]);
    const targets = targetRes.rows.length ? targetRes.rows[0] : { daily_target: 0, weekly_target: 0, monthly_target: 0 };
    
    const dailyTarget = Number(targets.daily_target);
    const weeklyTarget = Number(targets.weekly_target);
    const monthlyTarget = Number(targets.monthly_target);

    // 2. Calculate Transactions
    // Daily
    const dailyQ = `SELECT COALESCE(SUM(amount), 0) as total FROM transactions WHERE employee_id = $1 AND DATE(created_at + INTERVAL '5 hours 30 minutes') = $2::date`;
    const dailyRes = await client.query(dailyQ, [user_id, dateStr]);
    const dailyAchieved = Number(dailyRes.rows[0].total);

    // Weekly (ISO week)
    const weeklyQ = `
      SELECT COALESCE(SUM(amount), 0) as total 
      FROM transactions 
      WHERE employee_id = $1 AND date_trunc('week', created_at + INTERVAL '5 hours 30 minutes') = date_trunc('week', $2::date)
    `;
    const weeklyRes = await client.query(weeklyQ, [user_id, dateStr]);
    const weeklyAchieved = Number(weeklyRes.rows[0].total);

    // Monthly
    const monthlyQ = `
      SELECT COALESCE(SUM(amount), 0) as total 
      FROM transactions 
      WHERE employee_id = $1 AND EXTRACT(MONTH FROM created_at + INTERVAL '5 hours 30 minutes') = $2 AND EXTRACT(YEAR FROM created_at + INTERVAL '5 hours 30 minutes') = $3
    `;
    const monthlyRes = await client.query(monthlyQ, [user_id, month, year]);
    const monthlyAchieved = Number(monthlyRes.rows[0].total);

    // 3. Evaluate and Award Coins Automatically
    const rewards = [];
    let coinsToAdd = 0;

    await client.query('BEGIN');

    const checkAndAward = async (type, achieved, target, coins, remarkStr) => {
      if (target > 0 && achieved >= target && awardCoins) {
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

    // Daily reward
    await checkAndAward('daily', dailyAchieved, dailyTarget, 1000, `TARGET_DAILY_${dateStr}`);

    // Weekly reward
    const weekStartRes = await client.query(`SELECT date_trunc('week', $1::date)::date as week_start`, [dateStr]);
    const weekStart = weekStartRes.rows[0].week_start;
    const weekStr = formatDate(weekStart); 
    await checkAndAward('weekly', weeklyAchieved, weeklyTarget, 3000, `TARGET_WEEKLY_${weekStr}`);

    // Monthly reward
    const monthStr = `${year}-${String(month).padStart(2, '0')}`;
    await checkAndAward('monthly', monthlyAchieved, monthlyTarget, 5000, `TARGET_MONTHLY_${monthStr}`);

    if (coinsToAdd > 0) {
      await client.query(`UPDATE users SET coins = COALESCE(coins, 0) + $1 WHERE id = $2`, [coinsToAdd, user_id]);
    }

    await client.query('COMMIT');

    return {
      daily: { target: dailyTarget, achieved: dailyAchieved },
      weekly: { target: weeklyTarget, achieved: weeklyAchieved },
      monthly: { target: monthlyTarget, achieved: monthlyAchieved },
      rewards_just_awarded: rewards
    };
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Target evaluation error:', err);
    throw err;
  } finally {
    client.release();
  }
};

module.exports = { evaluateAndAwardTargets, formatDate };
