const { createPool } = require('../src/db');

function createTestPool() {
  return createPool(process.env.DB_NAME_TEST);
}

async function resetTables(pool) {
  for (const table of ['send_claims', 'load_events', 'follow_ups', 'saved_views', 'ai_reads']) await pool.query(`DELETE FROM ${table}`);
  await pool.query('DELETE FROM email_inquiries');
  await pool.query('DELETE FROM carrier_offers');
  await pool.query('DELETE FROM email_accounts');
  await pool.query('DELETE FROM loads');
  await pool.query('DELETE FROM users');
}

module.exports = { createTestPool, resetTables };
