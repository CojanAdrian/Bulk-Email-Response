const express = require('express');
const asyncHandler = require('../lib/asyncHandler');
const { composeReply } = require('../lib/replyComposer');
const { titleCaseCity, upperState } = require('../lib/normalizeLocation');
const { cleanCustomerName } = require('../lib/customerName');
const { withCoords } = require('../lib/cityCoords');
const { presentLoad } = require('../lib/presentLoad');

const LOAD_COLUMNS = [
  'load_number', 'origin_city', 'origin_state', 'origin_zip',
  'dest_city', 'dest_state', 'dest_zip', 'equipment', 'raw_equipment', 'weight',
  'target_pay', 'early_pu', 'late_pu', 'late_del', 'stops',
  'commodity', 'temperature', 'comment', 'customer', 'rev_code', 'load_type',
  'max_pay', 'total_charge', 'distance', 'salesperson', 'hold_reason',
];

// Deliberately excludes load_number (the upload/matching key -- editing it here
// could desync a load from future CSV re-uploads keyed on the original number),
// raw_equipment (an internal parsing artifact from CSV upload, not something a
// person types), and of course id/user_id/created_at/updated_at.
const EDITABLE_FIELDS = [
  'origin_city', 'origin_state', 'origin_zip',
  'dest_city', 'dest_state', 'dest_zip', 'equipment', 'weight',
  'target_pay', 'early_pu', 'late_pu', 'early_del', 'late_del', 'stops',
  'commodity', 'temperature', 'comment', 'status', 'custom_reply_body',
  'include_rate', 'extra_stops', 'customer', 'load_type',
  'max_pay', 'total_charge', 'distance', 'salesperson', 'hold_reason',
];
const MONEY_FIELDS = ['target_pay', 'max_pay', 'total_charge'];

// Loads per upload request; the browser splits bigger files.
const UPLOAD_CHUNK = 200;

const STATUS_VALUES = ['active', 'booked', 'covered'];
const LOAD_TYPES = ['contract', 'spot'];

// McLeod's "Rev Code" -> how the load was sold: CONT(ract) loads are part
// of a customer's contracted freight, SPOT loads are one-off market loads.
function loadTypeFromRevCode(revCode) {
  const code = String(revCode || '').trim().toUpperCase();
  if (code.startsWith('CONT')) return 'contract';
  if (code.startsWith('SPOT')) return 'spot';
  return null;
}

// Whitelisted so the sort column can never come from unvalidated user input
// straight into an ORDER BY clause.
const STATS_SORT_COLUMNS = {
  gp: 'gp', rate: 'rate', target_pay: 'l.target_pay', ran_at: 'booked_date', load_number: 'l.load_number',
  booked_at: 'booked_at_raw',
};

// Manually-typed city/state values get title-cased/uppercased so a reply or
// export never mixes "chicago" and "CHICAGO, Il" depending on how the user
// happened to type it. Only touches fields present in the body, so a
// partial PATCH doesn't accidentally require every location field.
function normalizeLoadBody(body) {
  const normalized = { ...body };
  if ('origin_city' in normalized) normalized.origin_city = titleCaseCity(normalized.origin_city);
  if ('origin_state' in normalized) normalized.origin_state = upperState(normalized.origin_state);
  if ('dest_city' in normalized) normalized.dest_city = titleCaseCity(normalized.dest_city);
  if ('dest_state' in normalized) normalized.dest_state = upperState(normalized.dest_state);
  if ('customer' in normalized) {
    normalized.customer = cleanCustomerName(normalized.customer);
  }
  if ('rev_code' in normalized) {
    const code = normalized.rev_code === null || normalized.rev_code === undefined ? '' : String(normalized.rev_code).trim().toUpperCase();
    normalized.rev_code = code === '' ? null : code;
    if (!('load_type' in normalized)) normalized.load_type = loadTypeFromRevCode(code);
  }
  if ('load_type' in normalized) {
    const type = normalized.load_type === null || normalized.load_type === undefined ? '' : String(normalized.load_type).trim().toLowerCase();
    normalized.load_type = LOAD_TYPES.includes(type) ? type : null;
  }
  for (const field of MONEY_FIELDS) {
    if (!(field in normalized) || normalized[field] === null || normalized[field] === undefined) continue;
    const n = Number(String(normalized[field]).replace(/[$,\s]/g, ''));
    normalized[field] = normalized[field] === '' || !Number.isFinite(n) ? null : Math.round(n * 100) / 100;
  }
  if ('distance' in normalized && normalized.distance !== null) {
    const n = Math.round(Number(normalized.distance));
    normalized.distance = Number.isFinite(n) && n > 0 ? n : null;
  }
  for (const field of ['salesperson', 'hold_reason']) {
    if (field in normalized) normalized[field] = normalized[field] ? String(normalized[field]).trim().slice(0, field === 'salesperson' ? 120 : 255) || null : null;
  }
  if ('extra_stops' in normalized && Array.isArray(normalized.extra_stops)) {
    normalized.extra_stops = normalized.extra_stops.map((stop) =>
      stop && typeof stop === 'object' ? { ...stop, city: titleCaseCity(stop.city), state: upperState(stop.state) } : stop
    );
  }
  return normalized;
}

// Runs fn inside one transaction: a multi-step change (a load and its
// carrier history) either fully happens or does not happen at all.
async function inTransaction(pool, fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// A line in a load's history timeline.
function logEvent(db, loadId, userId, kind, detail = null) {
  return db.query('INSERT INTO load_events (load_id, user_id, kind, detail) VALUES (?, ?, ?, ?)', [
    loadId, userId || null, kind, detail === null ? null : String(detail).slice(0, 500),
  ]);
}

// Remembers which McLeod fields you changed in the app, so the next CSV
// upload keeps your value (see the upload route).
async function markEdited(db, ids, fields) {
  const kept = fields.filter((field) => LOAD_COLUMNS.includes(field) && field !== 'load_number');
  if (!kept.length || !ids.length) return;
  const [rows] = await db.query(`SELECT id, edited_fields FROM loads WHERE id IN (${ids.map(() => '?').join(', ')})`, ids);
  for (const row of rows) {
    let current = [];
    try {
      current = Array.isArray(row.edited_fields) ? row.edited_fields : JSON.parse(row.edited_fields || '[]');
    } catch {
      current = [];
    }
    const next = [...new Set([...current, ...kept])];
    if (next.length !== current.length) await db.query('UPDATE loads SET edited_fields = ? WHERE id = ?', [JSON.stringify(next), row.id]);
  }
}

const STATUS_WORDS = { active: 'Back to active', booked: 'Booked', covered: 'Covered' };

function createLoadsRouter(pool, wsHub) {
  const router = express.Router();

  // A change reaches the load's owner and whoever made it (they differ when
  // an admin edits someone else's load).
  function emitChange(req, ownerIds, payload) {
    if (!wsHub) return;
    for (const id of new Set([...ownerIds, req.session.userId].filter(Boolean))) wsHub.emitToUser(id, 'load:changed', payload);
  }

  // The loads among ids this user may change.
  async function ownedLoads(req, ids, db = pool) {
    const clean = [...new Set((ids || []).map(Number).filter(Number.isInteger))];
    if (!clean.length) return [];
    const isAdmin = req.session.role === 'admin';
    const [rows] = await db.query(
      `SELECT id, user_id, status FROM loads WHERE id IN (${clean.map(() => '?').join(', ')})${isAdmin ? '' : ' AND user_id = ?'}`,
      isAdmin ? clean : [...clean, req.session.userId]
    );
    return rows;
  }

  router.get('/', asyncHandler(async (req, res) => {
    const { status } = req.query;
    const isAdmin = req.session.role === 'admin';
    const conditions = [];
    const params = [];
    if (!isAdmin) {
      conditions.push('user_id = ?');
      params.push(req.session.userId);
    }
    if (status) {
      conditions.push('status = ?');
      params.push(status);
    }
    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query(`SELECT * FROM loads ${whereClause} ORDER BY created_at DESC`, params);
    res.json(rows.map((row) => presentLoad(row)));
  }));

  // Booked loads with whatever rate/gp/carrier info was logged for them
  // (the most recent carrier_lane_history row tied to that load_id, if
  // any -- a load can only sensibly have one "current" booking's worth of
  // numbers even if it was logged more than once). Falls back to the
  // load's own updated_at date when nothing was ever logged, so a load
  // marked booked without going through the carrier popup still shows up
  // (with rate/gp blank) instead of silently vanishing from stats.
  // Registered before GET /:id so "stats" isn't parsed as an id.
  router.get('/stats', asyncHandler(async (req, res) => {
    const { from, to, sort, direction } = req.query;
    const sortColumn = STATS_SORT_COLUMNS[sort] || 'booked_date';
    const sortDirection = String(direction).toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const conditions = ["l.status = 'booked'", 'l.user_id = ?'];
    const params = [req.session.userId];
    if (from) {
      conditions.push('COALESCE(h.ran_at, DATE(l.updated_at)) >= ?');
      params.push(from);
    }
    if (to) {
      conditions.push('COALESCE(h.ran_at, DATE(l.updated_at)) <= ?');
      params.push(to);
    }

    const sql = `
      SELECT
        l.id, l.load_number, l.origin_city, l.origin_state, l.dest_city, l.dest_state,
        l.target_pay, h.rate, h.gp, h.driver_name, c.company_name AS carrier_name,
        -- DATE_FORMAT, not just COALESCE(...) -- returning a bare DATE/
        -- DATETIME value lets mysql2 hand it back as a JS Date, which then
        -- serializes through res.json() shifted by the server's local
        -- timezone (a booked_date of "2026-09-10" silently becoming
        -- "2026-09-09T21:00:00.000Z"). A formatted string sidesteps that.
        DATE_FORMAT(COALESCE(h.ran_at, DATE(l.updated_at)), '%Y-%m-%d') AS booked_date,
        -- When it was marked booked (exact time); older loads booked before
        -- booked_at existed fall back to their carrier entry / last update.
        DATE_FORMAT(COALESCE(l.booked_at, h.created_at, l.updated_at), '%Y-%m-%dT%H:%i:%s') AS booked_at,
        COALESCE(l.booked_at, h.created_at, l.updated_at) AS booked_at_raw,
        l.customer, l.load_type
      FROM loads l
      LEFT JOIN (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY load_id ORDER BY created_at DESC) AS rn
        FROM carrier_lane_history
        WHERE load_id IS NOT NULL
      ) h ON h.load_id = l.id AND h.rn = 1
      LEFT JOIN carriers c ON c.id = h.carrier_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${sortColumn} ${sortDirection}
    `;
    const [rawRows] = await pool.query(sql, params);
    const rows = rawRows.map(({ booked_at_raw: _sortOnly, ...row }) => withCoords(row));

    const totals = rows.reduce(
      (acc, row) => ({
        count: acc.count + 1,
        totalGp: acc.totalGp + (row.gp !== null ? Number(row.gp) : 0),
        totalRate: acc.totalRate + (row.rate !== null ? Number(row.rate) : 0),
        totalTargetPay: acc.totalTargetPay + (row.target_pay !== null ? Number(row.target_pay) : 0),
      }),
      { count: 0, totalGp: 0, totalRate: 0, totalTargetPay: 0 }
    );

    res.json({ loads: rows, totals });
  }));

  router.post('/', asyncHandler(async (req, res) => {
    const loadNumber = String(req.body.load_number ?? '').trim();
    if (loadNumber === '') {
      return res.status(400).json({ error: 'load_number is required' });
    }

    const userId = req.session.userId;
    const body = normalizeLoadBody(req.body);
    const columns = ['load_number', 'user_id'];
    const values = [loadNumber, userId];
    for (const field of EDITABLE_FIELDS) {
      if (body[field] !== undefined) {
        columns.push(field);
        values.push(field === 'extra_stops' ? JSON.stringify(body[field]) : body[field]);
      }
    }
    const placeholders = columns.map(() => '?').join(', ');

    let insertId;
    try {
      insertId = await inTransaction(pool, async (conn) => {
        const [result] = await conn.query(`INSERT INTO loads (${columns.join(', ')}) VALUES (${placeholders})`, values);
        await logEvent(conn, result.insertId, userId, 'created', 'Added by hand');
        return result.insertId;
      });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ error: `A load with number "${loadNumber}" already exists` });
      }
      throw err;
    }

    const [rows] = await pool.query('SELECT * FROM loads WHERE id = ?', [insertId]);
    const load = presentLoad(rows[0]);
    emitChange(req, [userId], { loadId: insertId, load });
    res.status(201).json(load);
  }));

  // Exact load-number lookup for the carrier lane-history form (see
  // CarrierSheet.jsx) -- typing a load number that exists autofills the
  // lane's origin/destination/rate/date instead of retyping them.
  // Registered before GET /:id so "lookup" isn't parsed as an id, same as
  // GET /stats above.
  router.get('/lookup', asyncHandler(async (req, res) => {
    const loadNumber = String(req.query.load_number || '').trim();
    if (!loadNumber) {
      return res.status(400).json({ error: 'load_number is required' });
    }
    const isAdmin = req.session.role === 'admin';
    const conditions = ['load_number = ?'];
    const params = [loadNumber];
    if (!isAdmin) {
      conditions.push('user_id = ?');
      params.push(req.session.userId);
    }
    const [rows] = await pool.query(`SELECT * FROM loads WHERE ${conditions.join(' AND ')}`, params);
    res.json(rows[0] ? presentLoad(rows[0]) : null);
  }));

  // The extras shown on a load: what you paid on this lane before (rate
  // memory), its history timeline, and who asked about it.
  router.get('/:id/insights', asyncHandler(async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM loads WHERE id = ?', [req.params.id]);
    const load = rows[0];
    const isAdmin = req.session.role === 'admin';
    if (!load || (!isAdmin && load.user_id !== req.session.userId)) {
      return res.status(404).json({ error: 'Load not found' });
    }
    const key = (city, state) => `${String(city || '').trim().toLowerCase()}|${String(state || '').trim().toUpperCase()}`;
    const [paid] = await pool.query(
      `SELECT h.rate, h.gp, h.origin_city, h.origin_state, h.dest_city, h.dest_state,
              DATE_FORMAT(COALESCE(h.ran_at, h.created_at), '%Y-%m-%d') AS day, c.company_name AS carrier_name
       FROM carrier_lane_history h LEFT JOIN carriers c ON c.id = h.carrier_id
       WHERE h.user_id = ? AND h.rate IS NOT NULL AND h.origin_state = ? AND h.dest_state = ?
       ORDER BY COALESCE(h.ran_at, h.created_at) DESC`,
      [load.user_id, load.origin_state, load.dest_state]
    );
    const sameCities = paid.filter((row) => key(row.origin_city, row.origin_state) === key(load.origin_city, load.origin_state) && key(row.dest_city, row.dest_state) === key(load.dest_city, load.dest_state));
    const runs = sameCities.length ? sameCities : paid;
    const rates = runs.map((row) => Number(row.rate));
    const [events] = await pool.query(
      `SELECT e.kind, e.detail, DATE_FORMAT(e.created_at, '%Y-%m-%dT%H:%i:%s') AS at, u.username
       FROM load_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.load_id = ? ORDER BY e.created_at DESC, e.id DESC LIMIT 60`,
      [load.id]
    );
    const [[asked]] = await pool.query(
      "SELECT COUNT(*) AS total, SUM(reply_status = 'pending_review') AS waiting FROM email_inquiries WHERE matched_load_id = ?",
      [load.id]
    );
    res.json({
      rateMemory: rates.length
        ? {
            scope: sameCities.length ? 'lane' : 'states',
            runs: rates.length,
            last: rates[0],
            lastDay: runs[0].day,
            lastCarrier: runs[0].carrier_name || null,
            high: Math.max(...rates),
            low: Math.min(...rates),
            average: Math.round(rates.reduce((a, b) => a + b, 0) / rates.length),
          }
        : null,
      events,
      inquiries: { total: Number(asked.total || 0), waiting: Number(asked.waiting || 0) },
    });
  }));

  router.get('/:id', asyncHandler(async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM loads WHERE id = ?', [req.params.id]);
    const load = rows[0];
    const isAdmin = req.session.role === 'admin';
    if (!load || (!isAdmin && load.user_id !== req.session.userId)) {
      return res.status(404).json({ error: 'Load not found' });
    }
    res.json(presentLoad(load));
  }));

  // Previews the auto-generated PU/DEL/Weight/Rate reply for a load, using
  // the exact same composer the poller uses -- so the frontend can prefill
  // a custom-reply textarea with a sensible starting point (e.g. to then
  // add the extra stop lines for a multi-pick/multi-drop load) instead of
  // duplicating the formatting logic client-side.
  router.get('/:id/preview-reply', asyncHandler(async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM loads WHERE id = ?', [req.params.id]);
    const load = rows[0];
    const isAdmin = req.session.role === 'admin';
    if (!load || (!isAdmin && load.user_id !== req.session.userId)) {
      return res.status(404).json({ error: 'Load not found' });
    }
    res.json({ body: composeReply(load) });
  }));

  router.patch('/:id', asyncHandler(async (req, res) => {
    const [existingRows] = await pool.query('SELECT id, user_id, status FROM loads WHERE id = ?', [req.params.id]);
    const existing = existingRows[0];
    const isAdmin = req.session.role === 'admin';
    if (!existing || (!isAdmin && existing.user_id !== req.session.userId)) {
      return res.status(404).json({ error: 'Load not found' });
    }

    const body = normalizeLoadBody(req.body);
    const updates = [];
    const values = [];
    for (const field of EDITABLE_FIELDS) {
      if (body[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(field === 'extra_stops' ? JSON.stringify(body[field]) : body[field]);
      }
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }
    // Stamp the moment a load becomes booked (Stats shows and sorts by it);
    // moving it off booked clears it.
    if (body.status !== undefined && body.status !== existing.status) {
      updates.push(body.status === 'booked' ? 'booked_at = NOW()' : 'booked_at = NULL');
    }
    values.push(existing.id);
    const statusChanged = body.status !== undefined && body.status !== existing.status;
    await inTransaction(pool, async (conn) => {
      await conn.query(`UPDATE loads SET ${updates.join(', ')} WHERE id = ?`, values);
      // Back to active means it was not booked after all: its run comes off
      // the carrier's history too, so the carrier no longer shows this load.
      if (body.status === 'active' && existing.status !== 'active') {
        await conn.query('DELETE FROM carrier_lane_history WHERE load_id = ?', [existing.id]);
      }
      if (statusChanged) await logEvent(conn, existing.id, req.session.userId, `status:${body.status}`, STATUS_WORDS[body.status]);
      const edited = EDITABLE_FIELDS.filter((f) => f !== 'status' && body[f] !== undefined);
      if (edited.length) await logEvent(conn, existing.id, req.session.userId, 'edited', edited.join(', ').replace(/_/g, ' '));
      await markEdited(conn, [existing.id], edited);
    });
    const [rows] = await pool.query('SELECT * FROM loads WHERE id = ?', [existing.id]);
    const load = presentLoad(rows[0]);
    emitChange(req, [existing.user_id], { loadId: existing.id, load });
    res.json(load);
  }));

  // Deletes loads with their carrier history in one transaction, and
  // returns everything removed so Undo can put it back exactly.
  async function deleteLoads(req, ids) {
    const owned = await ownedLoads(req, ids);
    if (!owned.length) return { deleted: 0, undo: null, owners: [], ids: [] };
    const okIds = owned.map((row) => row.id);
    const ph = okIds.map(() => '?').join(', ');
    const undo = await inTransaction(pool, async (conn) => {
      const [loads] = await conn.query(`SELECT * FROM loads WHERE id IN (${ph})`, okIds);
      const [history] = await conn.query(`SELECT * FROM carrier_lane_history WHERE load_id IN (${ph})`, okIds);
      await conn.query(`DELETE FROM carrier_lane_history WHERE load_id IN (${ph})`, okIds);
      await conn.query(`DELETE FROM loads WHERE id IN (${ph})`, okIds);
      return { loads, history };
    });
    return { deleted: okIds.length, undo, owners: [...new Set(owned.map((row) => row.user_id))], ids: okIds };
  }

  router.delete('/:id', asyncHandler(async (req, res) => {
    const out = await deleteLoads(req, [req.params.id]);
    if (!out.deleted) return res.status(404).json({ error: 'Load not found' });
    emitChange(req, out.owners, { loadId: out.ids[0], ids: out.ids, deleted: true });
    res.json({ ok: true, deleted: 1, undo: out.undo });
  }));

  router.post('/bulk-delete', asyncHandler(async (req, res) => {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'ids must be a non-empty array' });
    }
    const out = await deleteLoads(req, ids);
    emitChange(req, out.owners, { ids: out.ids, deleted: true });
    res.json({ deleted: out.deleted, undo: out.undo });
  }));

  // Undo a delete: the loads and their carrier history come back with the
  // same ids. Only loads this user owned are accepted.
  router.post('/restore', asyncHandler(async (req, res) => {
    const undo = req.body && req.body.undo;
    if (!undo || !Array.isArray(undo.loads) || !undo.loads.length) return res.status(400).json({ error: 'Nothing to restore' });
    const isAdmin = req.session.role === 'admin';
    const loads = undo.loads.filter((load) => load && (isAdmin || load.user_id === req.session.userId));
    const ids = new Set(loads.map((load) => load.id));
    const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
    const toSql = (value) => {
      if (value && typeof value === 'object') return JSON.stringify(value);
      if (typeof value === 'string' && ISO.test(value)) return new Date(value);
      return value;
    };
    const [loadCols] = await pool.query('SHOW COLUMNS FROM loads');
    const [historyCols] = await pool.query('SHOW COLUMNS FROM carrier_lane_history');
    const allowed = { loads: new Set(loadCols.map((c) => c.Field)), carrier_lane_history: new Set(historyCols.map((c) => c.Field)) };
    const insert = async (conn, table, row) => {
      const keys = Object.keys(row).filter((key) => allowed[table].has(key));
      await conn.query(`INSERT IGNORE INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map((key) => toSql(row[key])));
    };
    await inTransaction(pool, async (conn) => {
      for (const load of loads) await insert(conn, 'loads', load);
      for (const row of undo.history || []) if (row && ids.has(row.load_id)) await insert(conn, 'carrier_lane_history', row);
      for (const id of ids) await logEvent(conn, id, req.session.userId, 'restored', 'Undo');
    });
    emitChange(req, [...new Set(loads.map((load) => load.user_id))], { ids: [...ids] });
    res.json({ restored: ids.size });
  }));

  router.post('/bulk-status', asyncHandler(async (req, res) => {
    const { ids, status } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'ids must be a non-empty array' });
    }
    if (!STATUS_VALUES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${STATUS_VALUES.join(', ')}` });
    }
    const owned = await ownedLoads(req, ids);
    const okIds = owned.map((row) => row.id);
    if (okIds.length) {
      const ph = okIds.map(() => '?').join(', ');
      await inTransaction(pool, async (conn) => {
        // booked_at is assigned before status: MySQL evaluates SET left to
        // right with already-updated values, so this still sees the old status.
        await conn.query(
          `UPDATE loads SET booked_at = IF(? = 'booked', IF(status = 'booked', COALESCE(booked_at, NOW()), NOW()), NULL), status = ? WHERE id IN (${ph})`,
          [status, status, ...okIds]
        );
        // Loads moved back to active come off their carriers' history.
        if (status === 'active') await conn.query(`DELETE FROM carrier_lane_history WHERE load_id IN (${ph})`, okIds);
        for (const row of owned) if (row.status !== status) await logEvent(conn, row.id, req.session.userId, `status:${status}`, STATUS_WORDS[status]);
      });
    }
    emitChange(req, [...new Set(owned.map((row) => row.user_id))], { ids: okIds });
    // What each load was before, so the change can be undone.
    res.json({ updated: okIds.length, before: owned.map((row) => ({ id: row.id, status: row.status })) });
  }));

  router.post('/bulk-include-rate', asyncHandler(async (req, res) => {
    const { ids, includeRate } = req.body;
    // ids "all": every one of your active loads (Hide all rates).
    let owned;
    if (ids === 'all') {
      [owned] = await pool.query("SELECT id, user_id FROM loads WHERE user_id = ? AND status = 'active'", [req.session.userId]);
    } else {
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: 'ids must be a non-empty array' });
      }
      owned = await ownedLoads(req, ids);
    }
    const okIds = owned.map((row) => row.id);
    let affected = 0;
    if (okIds.length) {
      const [result] = await pool.query(`UPDATE loads SET include_rate = ? WHERE id IN (${okIds.map(() => '?').join(', ')})`, [includeRate ? 1 : 0, ...okIds]);
      affected = result.affectedRows;
    }
    emitChange(req, [...new Set(owned.map((row) => row.user_id))], { ids: okIds });
    res.json({ updated: affected });
  }));

  // Saves a McLeod CSV, in parts of up to UPLOAD_CHUNK loads (the browser
  // sends a 500-load file as several requests). Rows sharing the same
  // columns go in one multi-row statement. A field you changed in the app
  // (edited_fields) is kept: a re-upload does not put McLeod's value back.
  router.post('/upload', asyncHandler(async (req, res) => {
    const { loads } = req.body;
    if (!Array.isArray(loads)) {
      return res.status(400).json({ error: 'loads must be an array' });
    }
    if (loads.length > UPLOAD_CHUNK) {
      return res.status(400).json({ error: `Send at most ${UPLOAD_CHUNK} loads per request.` });
    }

    const userId = req.session.userId;
    const rows = loads.map(normalizeLoadBody).filter((load) => load && load.load_number !== undefined && load.load_number !== null && String(load.load_number).trim() !== '');
    let inserted = 0;
    let updated = 0;

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // Which numbers exist already decides "new" vs "updated" (MySQL's
      // affectedRows cannot tell an unchanged update from an insert).
      const numbers = [...new Set(rows.map((load) => String(load.load_number)))];
      const existing = new Set();
      if (numbers.length) {
        const [existingRows] = await connection.query(
          `SELECT load_number FROM loads WHERE user_id = ? AND load_number IN (${numbers.map(() => '?').join(', ')})`,
          [userId, ...numbers]
        );
        existingRows.forEach((row) => existing.add(String(row.load_number)));
      }

      // The last row wins when a file lists the same load twice.
      const byNumber = new Map(rows.map((load) => [String(load.load_number), load]));
      const groups = new Map();
      for (const load of byNumber.values()) {
        const columns = LOAD_COLUMNS.filter((col) => load[col] !== undefined);
        const signature = columns.join(',');
        if (!groups.has(signature)) groups.set(signature, { columns, loads: [] });
        groups.get(signature).loads.push(load);
      }
      for (const { columns, loads: group } of groups.values()) {
        const allColumns = [...columns, 'user_id'];
        const updateColumns = columns.filter((col) => col !== 'load_number');
        const updateClause = updateColumns.length
          ? updateColumns
              .map((col) => `${col} = IF(JSON_CONTAINS(COALESCE(edited_fields, JSON_ARRAY()), JSON_QUOTE('${col}')), ${col}, VALUES(${col}))`)
              .join(', ')
          : 'load_number = VALUES(load_number)';
        const rowSql = `(${allColumns.map(() => '?').join(', ')})`;
        const values = [];
        for (const load of group) values.push(...columns.map((col) => load[col]), userId);
        await connection.query(
          `INSERT INTO loads (${allColumns.join(', ')}) VALUES ${group.map(() => rowSql).join(', ')}
           ON DUPLICATE KEY UPDATE ${updateClause}`,
          values
        );
      }

      const fresh = [...byNumber.keys()].filter((number) => !existing.has(number));
      inserted = fresh.length;
      updated = byNumber.size - fresh.length;
      if (fresh.length) {
        const [newRows] = await connection.query(
          `SELECT id FROM loads WHERE user_id = ? AND load_number IN (${fresh.map(() => '?').join(', ')})`,
          [userId, ...fresh]
        );
        if (newRows.length) {
          await connection.query(
            `INSERT INTO load_events (load_id, user_id, kind, detail) VALUES ${newRows.map(() => "(?, ?, 'imported', 'From McLeod')").join(', ')}`,
            newRows.flatMap((row) => [row.id, userId])
          );
        }
      }

      await connection.commit();
      if (!req.body.more) emitChange(req, [userId], {});
      res.json({ inserted, updated });
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  }));

  // After a full upload: your active loads that were not in the file.
  // McLeod no longer lists them, so they were probably covered elsewhere;
  // the screen offers to mark them covered (with Undo).
  router.post('/missing-from-upload', asyncHandler(async (req, res) => {
    const numbers = Array.isArray(req.body.load_numbers) ? req.body.load_numbers.map(String) : [];
    if (!numbers.length) return res.json({ loads: [] });
    const seen = new Set(numbers);
    const [active] = await pool.query("SELECT id, load_number, origin_city, origin_state, dest_city, dest_state FROM loads WHERE user_id = ? AND status = 'active'", [req.session.userId]);
    res.json({ loads: active.filter((load) => !seen.has(String(load.load_number))) });
  }));

  return router;
}

module.exports = { createLoadsRouter, LOAD_COLUMNS, EDITABLE_FIELDS, markEdited, normalizeLoadBody, UPLOAD_CHUNK };
