const pool = require('./db');

async function test() {
  const q = `
    SELECT ar.score, ar.answers
    FROM assignment_results ar
    WHERE ar.answers != '{}'::jsonb
    LIMIT 1;
  `
  const { rows } = await pool.query(q);
  console.log("Type of answers:", typeof rows[0].answers);
  console.log("Answers:", rows[0].answers);
  console.log("Is array?", Array.isArray(rows[0].answers));
  process.exit(0);
}

test();
