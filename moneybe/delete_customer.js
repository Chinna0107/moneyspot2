const { Client } = require('pg');
require('dotenv').config();

async function deleteCustomer() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 30000,
  });

  try {
    await client.connect();
    console.log('Connected to DB. Deleting test customer...');
    
    // Delete from customers table
    const custRes = await client.query(`DELETE FROM customers WHERE phone = $1 OR email = $2`, ['8179860935', 'kancharlahemanth89@gmail.com']);
    console.log(`Deleted ${custRes.rowCount} record(s) from customers table.`);
    
  } catch (error) {
    console.error('Error deleting customer:', error);
  } finally {
    await client.end();
  }
}

deleteCustomer();
