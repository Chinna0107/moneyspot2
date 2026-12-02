const { Client } = require('pg');
require('dotenv').config();

async function updatePhone() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
  });

  try {
    await client.connect();
    console.log('Connected to DB. Updating Phone from 8179860935 to 8179860988...');
    
    // Update in customers table
    const custRes = await client.query(`UPDATE customers SET phone = $1 WHERE phone = $2`, ['8179860988', '8179860935']);
    console.log(`Updated ${custRes.rowCount} record(s) in customers table.`);

    // Update in transactions table
    const txnRes = await client.query(`
      UPDATE transactions 
      SET cust_mobile = $1 
      WHERE cust_mobile = $2
    `, ['8179860988', '8179860935']);
    console.log(`Updated ${txnRes.rowCount} record(s) in transactions table.`);
    
  } catch (error) {
    console.error('Error updating Phone:', error);
  } finally {
    await client.end();
  }
}

updatePhone();
