const { Client } = require('pg');
require('dotenv').config();

async function updatePan() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
  });

  try {
    await client.connect();
    console.log('Connected to DB. Updating PAN from PRUPK7370D to PRUPK9809D...');
    
    // Update in customers table
    const custRes = await client.query(`UPDATE customers SET pan = $1 WHERE pan = $2`, ['PRUPK9809D', 'PRUPK7370D']);
    console.log(`Updated ${custRes.rowCount} record(s) in customers table.`);

    // Update in transactions table just in case it's stored there as well
    const txnRes = await client.query(`
      UPDATE transactions 
      SET cust_pan = $1 
      WHERE cust_pan = $2
    `, ['PRUPK9809D', 'PRUPK7370D']);
    console.log(`Updated ${txnRes.rowCount} record(s) in transactions table.`);
    
  } catch (error) {
    console.error('Error updating PAN:', error);
  } finally {
    await client.end();
  }
}

updatePan();
