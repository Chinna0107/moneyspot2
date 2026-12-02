const { Client } = require('pg');
require('dotenv').config();

async function updateAadhar() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
  });

  try {
    await client.connect();
    console.log('Connected to DB. Updating Aadhar from 617342663248 to 617342663299...');
    
    // Update in customers table
    const custRes = await client.query(`UPDATE customers SET aadhar = $1 WHERE aadhar = $2`, ['617342663299', '617342663248']);
    console.log(`Updated ${custRes.rowCount} record(s) in customers table.`);

    // Update in transactions table
    const txnRes = await client.query(`
      UPDATE transactions 
      SET cust_aadhar = $1 
      WHERE cust_aadhar = $2
    `, ['617342663299', '617342663248']);
    console.log(`Updated ${txnRes.rowCount} record(s) in transactions table.`);
    
  } catch (error) {
    console.error('Error updating Aadhar:', error);
  } finally {
    await client.end();
  }
}

updateAadhar();
