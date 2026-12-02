const { Client } = require('pg');
require('dotenv').config();

async function runMigration() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  try {
    await client.connect();
    await client.query("ALTER TABLE assignment_questions ADD COLUMN IF NOT EXISTS marks INTEGER DEFAULT 1;");
    await client.query("ALTER TABLE assignment_results ADD COLUMN IF NOT EXISTS total_marks INTEGER;");
    
    // For backwards compatibility on old results, set total_marks to total_questions where total_marks is null
    await client.query("UPDATE assignment_results SET total_marks = total_questions WHERE total_marks IS NULL;");

    console.log("Migration successful");
  } catch (err) {
    console.error("Migration failed:", err);
  } finally {
    await client.end();
  }
}

runMigration();
