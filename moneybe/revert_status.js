const { Client } = require('pg');
require('dotenv').config();

async function revertStatus() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
  });

  try {
    await client.connect();
    console.log('Connected to DB. Reverting status to pending...');
    
    // Update in customers table
    const custRes = await client.query(`UPDATE customers SET status = 'pending', reviewed_by = NULL, reviewed_at = NULL WHERE phone = $1 OR email = $2`, ['8179860935', 'kancharlahemanth89@gmail.com']);
    console.log(`Updated ${custRes.rowCount} record(s) in customers table back to pending.`);
    
  } catch (error) {
    console.error('Error reverting status:', error);
  } finally {
    await client.end();
  }
}

revertStatus();
