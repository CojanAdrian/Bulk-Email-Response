require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');

const schema = fs.readFileSync(path.join(__dirname, '..', 'sql', 'schema.sql'), 'utf8');

async function setupDatabase(databaseName) {
  const rootConn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  });
  await rootConn.query(`CREATE DATABASE IF NOT EXISTS \`${databaseName}\``);
  await rootConn.end();

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: databaseName,
    multipleStatements: true,
  });
  await conn.query(schema);
  await conn.end();
}

async function ensureAdminUser() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  const [existing] = await conn.query('SELECT id FROM users WHERE username = ?', [process.env.ADMIN_USERNAME]);
  if (existing.length === 0) {
    const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);
    await conn.query('INSERT INTO users (username, password_hash) VALUES (?, ?)', [process.env.ADMIN_USERNAME, passwordHash]);
    console.log(`Created admin user "${process.env.ADMIN_USERNAME}"`);
  } else {
    console.log(`Admin user "${process.env.ADMIN_USERNAME}" already exists, skipping`);
  }
  await conn.end();
}

async function migrateSchema(databaseName) {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: databaseName,
  });

  const [roleCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'`,
    [databaseName]
  );
  if (roleCol[0].count === 0) {
    await conn.query(`ALTER TABLE users ADD COLUMN role ENUM('admin','user') NOT NULL DEFAULT 'user'`);
  }

  const [googleIdCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME = 'google_id'`,
    [databaseName]
  );
  if (googleIdCol[0].count === 0) {
    await conn.query(`ALTER TABLE users ADD COLUMN google_id VARCHAR(255) NULL UNIQUE`);
  }

  // Google accounts have no password (password_hash must be nullable) and
  // sign-up defaults username to the full Gmail address, which the original
  // VARCHAR(50) is too short to reliably hold.
  const [usersColInfo] = await conn.query(
    `SELECT COLUMN_NAME, IS_NULLABLE, CHARACTER_MAXIMUM_LENGTH FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users' AND COLUMN_NAME IN ('password_hash', 'username')`,
    [databaseName]
  );
  const passwordHashCol = usersColInfo.find((c) => c.COLUMN_NAME === 'password_hash');
  if (passwordHashCol && passwordHashCol.IS_NULLABLE === 'NO') {
    await conn.query(`ALTER TABLE users MODIFY COLUMN password_hash VARCHAR(255) NULL`);
  }
  const usernameCol = usersColInfo.find((c) => c.COLUMN_NAME === 'username');
  if (usernameCol && usernameCol.CHARACTER_MAXIMUM_LENGTH < 255) {
    await conn.query(`ALTER TABLE users MODIFY COLUMN username VARCHAR(255) NOT NULL`);
  }

  const [autoSendCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'email_accounts' AND COLUMN_NAME = 'auto_send_enabled'`,
    [databaseName]
  );
  if (autoSendCol[0].count === 0) {
    await conn.query(`ALTER TABLE email_accounts ADD COLUMN auto_send_enabled TINYINT(1) NOT NULL DEFAULT 0`);
  }

  const [signatureCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'email_accounts' AND COLUMN_NAME = 'signature'`,
    [databaseName]
  );
  if (signatureCol[0].count === 0) {
    await conn.query(`ALTER TABLE email_accounts ADD COLUMN signature TEXT NULL`);
  }

  const [userIdCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'loads' AND COLUMN_NAME = 'user_id'`,
    [databaseName]
  );
  if (userIdCol[0].count === 0) {
    await conn.query(`ALTER TABLE loads ADD COLUMN user_id INT NULL`);
  }

  const [rawEquipmentCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'loads' AND COLUMN_NAME = 'raw_equipment'`,
    [databaseName]
  );
  if (rawEquipmentCol[0].count === 0) {
    await conn.query(`ALTER TABLE loads ADD COLUMN raw_equipment VARCHAR(20) NULL`);
  }

  const [statusCol] = await conn.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'loads' AND COLUMN_NAME = 'status'`,
    [databaseName]
  );
  if (statusCol[0] && !statusCol[0].COLUMN_TYPE.includes("'covered'")) {
    await conn.query(`ALTER TABLE loads MODIFY COLUMN status ENUM('active','booked','covered','expired') NOT NULL DEFAULT 'active'`);
  }

  const [customReplyCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'loads' AND COLUMN_NAME = 'custom_reply_body'`,
    [databaseName]
  );
  if (customReplyCol[0].count === 0) {
    await conn.query(`ALTER TABLE loads ADD COLUMN custom_reply_body TEXT NULL`);
  }

  const [includeRateCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'loads' AND COLUMN_NAME = 'include_rate'`,
    [databaseName]
  );
  if (includeRateCol[0].count === 0) {
    await conn.query(`ALTER TABLE loads ADD COLUMN include_rate TINYINT(1) NOT NULL DEFAULT 1`);
  }

  const [extraStopsCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'loads' AND COLUMN_NAME = 'extra_stops'`,
    [databaseName]
  );
  if (extraStopsCol[0].count === 0) {
    await conn.query(`ALTER TABLE loads ADD COLUMN extra_stops JSON NULL`);
  }

  const [earlyDelCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'loads' AND COLUMN_NAME = 'early_del'`,
    [databaseName]
  );
  if (earlyDelCol[0].count === 0) {
    await conn.query(`ALTER TABLE loads ADD COLUMN early_del DATETIME NULL AFTER late_pu`);
  }

  const [indexRows] = await conn.query(`SHOW INDEX FROM loads WHERE Key_name != 'PRIMARY'`);
  const indexMap = {};
  indexRows.forEach((row) => {
    if (!indexMap[row.Key_name]) indexMap[row.Key_name] = { unique: row.Non_unique === 0, columns: [] };
    indexMap[row.Key_name].columns[row.Seq_in_index - 1] = row.Column_name;
  });

  for (const [name, info] of Object.entries(indexMap)) {
    if (info.unique && info.columns.length === 1 && info.columns[0] === 'load_number') {
      await conn.query(`ALTER TABLE loads DROP INDEX \`${name}\``);
      delete indexMap[name];
    }
  }

  const hasComposite = Object.values(indexMap).some(
    (info) => info.unique && info.columns.join(',') === 'user_id,load_number'
  );
  if (!hasComposite) {
    await conn.query(`ALTER TABLE loads ADD UNIQUE KEY uniq_user_load_number (user_id, load_number)`);
  }

  await conn.query(
    `UPDATE loads l JOIN users u ON u.username = ? SET l.user_id = u.id WHERE l.user_id IS NULL`,
    [process.env.ADMIN_USERNAME]
  );
  await conn.query(`UPDATE users SET role = 'admin' WHERE username = ?`, [process.env.ADMIN_USERNAME]);

  const [orphanedRows] = await conn.query('SELECT COUNT(*) AS count FROM loads WHERE user_id IS NULL');
  if (orphanedRows[0].count > 0) {
    console.warn(
      `Warning: ${orphanedRows[0].count} load(s) in "${databaseName}" have no owner (user_id IS NULL) ` +
        `after migration — they will be invisible to non-admin users. This usually means ADMIN_USERNAME ` +
        `doesn't match any existing user; check your .env.`
    );
  }

  const replyColumns = [
    ['reply_status', `ALTER TABLE email_inquiries ADD COLUMN reply_status ENUM('none','pending_review','auto_sent','sent','rejected') NOT NULL DEFAULT 'none'`],
    ['reply_body', `ALTER TABLE email_inquiries ADD COLUMN reply_body TEXT NULL`],
    ['reply_sent_at', `ALTER TABLE email_inquiries ADD COLUMN reply_sent_at DATETIME NULL`],
    ['gmail_thread_id', `ALTER TABLE email_inquiries ADD COLUMN gmail_thread_id VARCHAR(255) NULL`],
    ['gmail_in_reply_to', `ALTER TABLE email_inquiries ADD COLUMN gmail_in_reply_to VARCHAR(255) NULL`],
    ['ref_mismatch', `ALTER TABLE email_inquiries ADD COLUMN ref_mismatch TINYINT(1) NOT NULL DEFAULT 0`],
  ];
  for (const [columnName, alterSql] of replyColumns) {
    const [col] = await conn.query(
      `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'email_inquiries' AND COLUMN_NAME = ?`,
      [databaseName, columnName]
    );
    if (col[0].count === 0) {
      await conn.query(alterSql);
    }
  }

  // 'manual' records that a human chose this inquiry's match via the
  // review queue's re-assign control -- distinguishing it from every
  // heuristic tier matters because it is the only tier known-correct by
  // construction (see the sub-project 1 design spec).
  const [matchTierCol] = await conn.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'email_inquiries' AND COLUMN_NAME = 'match_tier'`,
    [databaseName]
  );
  if (matchTierCol[0] && !matchTierCol[0].COLUMN_TYPE.includes("'manual'")) {
    await conn.query(`ALTER TABLE email_inquiries MODIFY COLUMN match_tier ENUM('load_number','city_state','city','state','manual','none') NOT NULL DEFAULT 'none'`);
  }
  // 'offer': a carrier replied to the email you sent them about a load from
  // "Find trucks on DAT" -- the load is known, not guessed.
  const [offerTierCol] = await conn.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'email_inquiries' AND COLUMN_NAME = 'match_tier'`,
    [databaseName]
  );
  if (offerTierCol[0] && !offerTierCol[0].COLUMN_TYPE.includes("'offer'")) {
    await conn.query(`ALTER TABLE email_inquiries MODIFY COLUMN match_tier ENUM('load_number','city_state','city','state','manual','offer','none') NOT NULL DEFAULT 'none'`);
  }

  await conn.query(`
    CREATE TABLE IF NOT EXISTS carriers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      mc_number VARCHAR(20) NULL,
      company_name VARCHAR(255) NOT NULL,
      dispatcher_name VARCHAR(255) NULL,
      dispatcher_phone VARCHAR(30) NULL,
      equipment_types JSON NULL,
      equipment_notes TEXT NULL,
      operating_states JSON NULL,
      operating_notes TEXT NULL,
      comment TEXT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_carriers_user_mc (user_id, mc_number),
      INDEX idx_carriers_user_company (user_id, company_name)
    )
  `);

  const carrierEmailCol = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'carriers' AND COLUMN_NAME = 'dispatcher_email'`,
    [databaseName]
  );
  if (carrierEmailCol[0][0].count === 0) {
    await conn.query(`ALTER TABLE carriers ADD COLUMN dispatcher_email VARCHAR(255) NULL AFTER dispatcher_phone`);
  }

  await conn.query(`
    CREATE TABLE IF NOT EXISTS carrier_lane_history (
      id INT AUTO_INCREMENT PRIMARY KEY,
      carrier_id INT NOT NULL,
      user_id INT NOT NULL,
      load_id INT NULL,
      origin_city VARCHAR(255) NOT NULL,
      origin_state VARCHAR(2) NOT NULL,
      origin_lat DECIMAL(9,6) NULL,
      origin_lng DECIMAL(9,6) NULL,
      dest_city VARCHAR(255) NOT NULL,
      dest_state VARCHAR(2) NOT NULL,
      dest_lat DECIMAL(9,6) NULL,
      dest_lng DECIMAL(9,6) NULL,
      rate DECIMAL(10,2) NULL,
      gp DECIMAL(10,2) NULL,
      driver_name VARCHAR(255) NULL,
      driver_phone VARCHAR(30) NULL,
      comment TEXT NULL,
      ran_at DATE NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_history_user (user_id),
      INDEX idx_history_carrier (carrier_id),
      CONSTRAINT fk_history_carrier FOREIGN KEY (carrier_id) REFERENCES carriers(id) ON DELETE CASCADE
    )
  `);

  const [historyGpCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'carrier_lane_history' AND COLUMN_NAME = 'gp'`,
    [databaseName]
  );
  if (historyGpCol[0].count === 0) {
    await conn.query(`ALTER TABLE carrier_lane_history ADD COLUMN gp DECIMAL(10,2) NULL AFTER rate`);
  }

  await conn.query(`
    CREATE TABLE IF NOT EXISTS geocode_cache (
      id INT AUTO_INCREMENT PRIMARY KEY,
      city_state_key VARCHAR(255) NOT NULL UNIQUE,
      lat DECIMAL(9,6) NOT NULL,
      lng DECIMAL(9,6) NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const loadsGeoColumns = [
    ['origin_lat', `ALTER TABLE loads ADD COLUMN origin_lat DECIMAL(9,6) NULL`],
    ['origin_lng', `ALTER TABLE loads ADD COLUMN origin_lng DECIMAL(9,6) NULL`],
    ['dest_lat', `ALTER TABLE loads ADD COLUMN dest_lat DECIMAL(9,6) NULL`],
    ['dest_lng', `ALTER TABLE loads ADD COLUMN dest_lng DECIMAL(9,6) NULL`],
  ];
  for (const [columnName, alterSql] of loadsGeoColumns) {
    const [col] = await conn.query(
      `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'loads' AND COLUMN_NAME = ?`,
      [databaseName, columnName]
    );
    if (col[0].count === 0) {
      await conn.query(alterSql);
    }
  }

  // Customer the load was for (McLeod CSV's "Customer" column, or typed on
  // Add/Edit Load) -- and on lane history, for a run logged by hand that
  // isn't linked to a load. Powers the Customers tab.
  // rev_code is McLeod's raw "Rev Code" (e.g. CONT); load_type is what it
  // means for us -- 'contract' or 'spot' -- so customers can be split by it.
  const customerColumns = [
    ['loads', 'customer', `ALTER TABLE loads ADD COLUMN customer VARCHAR(255) NULL`],
    ['carrier_lane_history', 'customer', `ALTER TABLE carrier_lane_history ADD COLUMN customer VARCHAR(255) NULL`],
    ['loads', 'rev_code', `ALTER TABLE loads ADD COLUMN rev_code VARCHAR(20) NULL`],
    ['loads', 'load_type', `ALTER TABLE loads ADD COLUMN load_type VARCHAR(20) NULL`],
    ['loads', 'booked_at', `ALTER TABLE loads ADD COLUMN booked_at DATETIME NULL`],
  ];
  for (const [tableName, columnName, alterSql] of customerColumns) {
    const [col] = await conn.query(
      `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [databaseName, tableName, columnName]
    );
    if (col[0].count === 0) {
      await conn.query(alterSql);
    }
  }

  // Your own best carriers, marked with a star.
  const [starredCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'carriers' AND COLUMN_NAME = 'starred'`,
    [databaseName]
  );
  if (starredCol[0].count === 0) {
    await conn.query(`ALTER TABLE carriers ADD COLUMN starred TINYINT(1) NOT NULL DEFAULT 0`);
  }

  // The carrier's MC numbers found in the full email, best first, comma
  // separated, for the Highway check (MC Check extension).
  const [mcCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'email_inquiries' AND COLUMN_NAME = 'carrier_mcs'`,
    [databaseName]
  );
  if (mcCol[0].count === 0) {
    await conn.query(`ALTER TABLE email_inquiries ADD COLUMN carrier_mcs VARCHAR(64) NULL`);
  }

  // When a waiting inquiry's Gmail thread was last checked for a reply you
  // sent from Gmail itself (see closeAnsweredInquiries in emailPoller.js).
  const [checkedCol] = await conn.query(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'email_inquiries' AND COLUMN_NAME = 'gmail_checked_at'`,
    [databaseName]
  );
  if (checkedCol[0].count === 0) {
    await conn.query(`ALTER TABLE email_inquiries ADD COLUMN gmail_checked_at DATETIME NULL`);
  }

  // Emails sent to carriers about a load from "Find trucks on DAT".
  await conn.query(`
    CREATE TABLE IF NOT EXISTS carrier_offers (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      load_id INT NOT NULL,
      email VARCHAR(255) NOT NULL,
      carrier_name VARCHAR(255) NULL,
      carrier_mc VARCHAR(12) NULL,
      gmail_thread_id VARCHAR(255) NULL,
      gmail_message_id VARCHAR(255) NULL,
      sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      KEY idx_offer_load (load_id),
      KEY idx_offer_thread (gmail_thread_id)
    )
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS user_settings (
      user_id INT PRIMARY KEY,
      settings JSON NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  // Strip McLeod's "<CODE> - " prefix from customers saved before names were
  // cleaned on import (see src/lib/customerName.js). Case-sensitive match
  // ('c'), so only an all-caps code is ever removed. Safe to re-run.
  // ---- Added on feature/nightline-3d. Only new tables and new nullable
  // columns, so the previous version of the app keeps working on the same
  // database if Railway is switched back to it. ----
  async function addColumn(table, column, definition) {
    const [rows] = await conn.query(
      'SELECT COUNT(*) AS count FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [databaseName, table, column]
    );
    if (rows[0].count === 0) await conn.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
  // McLeod fields changed in the app, kept when the CSV is uploaded again.
  await addColumn('loads', 'edited_fields', 'JSON NULL');
  // Gmail health: when the last check finished well, and the last error.
  await addColumn('email_accounts', 'poll_ok_at', 'DATETIME NULL');
  await addColumn('email_accounts', 'poll_error', 'TEXT NULL');
  await addColumn('email_accounts', 'poll_error_at', 'DATETIME NULL');
  // McLeod columns the import used to drop.
  await addColumn('loads', 'max_pay', 'DECIMAL(10,2) NULL');
  await addColumn('loads', 'total_charge', 'DECIMAL(10,2) NULL');
  await addColumn('loads', 'distance', 'INT NULL');
  await addColumn('loads', 'salesperson', 'VARCHAR(120) NULL');
  await addColumn('loads', 'hold_reason', 'VARCHAR(255) NULL');

  // One row per reply being sent: the claim that stops a double send.
  await conn.query(`
    CREATE TABLE IF NOT EXISTS send_claims (
      inquiry_id INT PRIMARY KEY,
      user_id INT NOT NULL,
      state ENUM('sending','sent','failed') NOT NULL DEFAULT 'sending',
      error TEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  // What happened to each load, for its history timeline.
  await conn.query(`
    CREATE TABLE IF NOT EXISTS load_events (
      id INT AUTO_INCREMENT PRIMARY KEY,
      load_id INT NOT NULL,
      user_id INT NULL,
      kind VARCHAR(40) NOT NULL,
      detail VARCHAR(500) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      KEY idx_events_load (load_id, created_at)
    )
  `);
  await conn.query(`
    CREATE TABLE IF NOT EXISTS follow_ups (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      load_id INT NULL,
      carrier_id INT NULL,
      note VARCHAR(500) NOT NULL,
      due_at DATETIME NOT NULL,
      done_at DATETIME NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      KEY idx_followups_user (user_id, done_at, due_at)
    )
  `);
  await conn.query(`
    CREATE TABLE IF NOT EXISTS saved_views (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      name VARCHAR(80) NOT NULL,
      view JSON NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      KEY idx_views_user (user_id)
    )
  `);
  // What the AI read in a carrier email, and its drafted reply.
  await conn.query(`
    CREATE TABLE IF NOT EXISTS ai_reads (
      inquiry_id INT PRIMARY KEY,
      load_id INT NULL,
      mc VARCHAR(12) NULL,
      offer DECIMAL(10,2) NULL,
      truck VARCHAR(120) NULL,
      empty_at VARCHAR(160) NULL,
      question VARCHAR(500) NULL,
      draft TEXT NULL,
      model VARCHAR(60) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  // What kind of email AI took it for: inquiry, marketing, notification, other.
  await addColumn('ai_reads', 'kind', 'VARCHAR(20) NULL');
  // How the draft was written (2: the planning comment is always in it).
  await addColumn('ai_reads', 'draft_v', 'TINYINT NULL');

  for (const table of ['loads', 'carrier_lane_history']) {
    await conn.query(
      `UPDATE ${table}
       SET customer = TRIM(SUBSTRING(customer, LOCATE(' - ', customer) + 3))
       WHERE customer IS NOT NULL AND REGEXP_LIKE(customer, '^[A-Z0-9]{3,15}[[:space:]]+-[[:space:]]+[^[:space:]]', 'c')`
    );
  }

  await conn.end();
}

function assertRequiredEnvVars() {
  const required = ['DB_HOST', 'DB_USER', 'DB_NAME', 'DB_NAME_TEST', 'ADMIN_USERNAME', 'ADMIN_PASSWORD'];
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }
}

async function main() {
  assertRequiredEnvVars();
  await setupDatabase(process.env.DB_NAME);
  await setupDatabase(process.env.DB_NAME_TEST);
  await ensureAdminUser();
  await migrateSchema(process.env.DB_NAME);
  await migrateSchema(process.env.DB_NAME_TEST);
  console.log('Database setup complete.');
}

// Brings an existing database up to date: re-runs schema.sql (every table
// is CREATE TABLE IF NOT EXISTS) and every idempotent column migration.
// Called by server.js on every boot, so a deploy never runs new code
// against a database that's missing its new columns.
async function ensureSchema(databaseName) {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: databaseName,
    multipleStatements: true,
  });
  try {
    await conn.query(schema);
  } finally {
    await conn.end();
  }
  await migrateSchema(databaseName);
}

module.exports = { ensureSchema, migrateSchema };

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
