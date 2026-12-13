const { normalizeLoadBody, markEdited } = require('../routes/loads');

// What AI may change on a load, and the shape each value must have.
const TEXT = (max) => (value) => (value === null || value === '' ? null : String(value).slice(0, max));
const MONEY = (value) => {
  if (value === null || value === '') return null;
  const n = Number(String(value).replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 && n < 1000000 ? Math.round(n * 100) / 100 : undefined;
};
const WHEN = (value) => {
  if (value === null || value === '') return null;
  const m = String(value).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/);
  return m ? `${m[1]} ${m[2]}:${m[3]}:00` : undefined;
};
const ONE_OF = (...allowed) => (value) => (value === null ? null : allowed.includes(String(value).toLowerCase()) ? String(value).toLowerCase() : undefined);

const FIELDS = {
  target_pay: MONEY,
  max_pay: MONEY,
  include_rate: (value) => (typeof value === 'boolean' ? value : value === 'true' ? true : value === 'false' ? false : undefined),
  status: (value) => (['active', 'booked', 'covered'].includes(value) ? value : undefined),
  comment: TEXT(1000),
  equipment: TEXT(60),
  weight: TEXT(30),
  commodity: TEXT(120),
  temperature: TEXT(40),
  customer: TEXT(120),
  hold_reason: TEXT(200),
  load_type: ONE_OF('contract', 'spot'),
  early_pu: WHEN,
  late_pu: WHEN,
  early_del: WHEN,
  late_del: WHEN,
  origin_city: TEXT(80),
  origin_state: (value) => (/^[A-Za-z]{2}$/.test(String(value || '')) ? String(value).toUpperCase() : undefined),
  dest_city: TEXT(80),
  dest_state: (value) => (/^[A-Za-z]{2}$/.test(String(value || '')) ? String(value).toUpperCase() : undefined),
};

const LABELS = {
  target_pay: 'Target rate', max_pay: 'Max pay', include_rate: 'Rate in replies', status: 'Status', comment: 'Comment',
  equipment: 'Equipment', weight: 'Weight', commodity: 'Commodity', temperature: 'Temperature', customer: 'Customer',
  hold_reason: 'Hold', load_type: 'Type', early_pu: 'Pickup', late_pu: 'Pickup by', early_del: 'Delivery', late_del: 'Delivery by',
  origin_city: 'Origin city', origin_state: 'Origin state', dest_city: 'Destination city', dest_state: 'Destination state',
};

// Keeps the fields AI may set with a value of the right shape.
function cleanFields(set) {
  const fields = {};
  for (const [key, raw] of Object.entries(set || {})) {
    if (!FIELDS[key]) continue;
    const value = FIELDS[key](raw);
    if (value !== undefined) fields[key] = value;
  }
  return fields;
}

const pad = (n) => String(n).padStart(2, '0');
function comparable(key, value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())} ${pad(value.getHours())}:${pad(value.getMinutes())}:00`;
  if (key === 'include_rate') return Boolean(value);
  if (key === 'target_pay' || key === 'max_pay') return Number(value);
  return value;
}

const laneOf = (load) => `${load.origin_city || '?'}, ${load.origin_state || ''} → ${load.dest_city || '?'}, ${load.dest_state || ''}`;

// AI's plan, checked: only your loads, only allowed fields, and only what
// actually changes, with each load's value before and after.
function preview(plan, loads) {
  const byId = new Map(loads.map((load) => [load.id, load]));
  const seen = new Set();
  const changes = [];
  for (const group of plan.groups || []) {
    const fields = cleanFields(group && group.set);
    if (!Object.keys(fields).length) continue;
    for (const rawId of (group && group.load_ids) || []) {
      const load = byId.get(Number(rawId));
      if (!load || seen.has(load.id)) continue;
      const diff = {};
      for (const [key, to] of Object.entries(fields)) {
        const from = comparable(key, load[key]);
        if (from !== comparable(key, to)) diff[key] = { label: LABELS[key], from, to };
      }
      if (!Object.keys(diff).length) continue;
      seen.add(load.id);
      changes.push({ id: load.id, load_number: load.load_number, lane: laneOf(load), fields: diff });
    }
  }
  const deletes = [...new Set((plan.delete_ids || []).map(Number))]
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((load) => ({ id: load.id, load_number: load.load_number, lane: laneOf(load) }));
  return { summary: plan.summary, unclear: plan.unclear, changes, deletes };
}

// Applies checked changes to your own loads in one transaction. Returns
// the values from before, so the same call can undo it.
async function applyChanges(pool, userId, items) {
  const wanted = (Array.isArray(items) ? items : []).slice(0, 2000);
  const ids = [...new Set(wanted.map((item) => Number(item && item.id)).filter(Number.isInteger))];
  if (!ids.length) return { updated: 0, undo: [] };
  const [rows] = await pool.query(`SELECT * FROM loads WHERE user_id = ? AND id IN (${ids.map(() => '?').join(', ')})`, [userId, ...ids]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const undo = [];
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const item of wanted) {
      const load = byId.get(Number(item && item.id));
      if (!load) continue;
      const fields = normalizeLoadBody(cleanFields(item.fields));
      const keys = Object.keys(fields).filter((key) => FIELDS[key]);
      if (!keys.length) continue;
      const before = {};
      for (const key of keys) before[key] = comparable(key, load[key]);
      const sets = keys.map((key) => `${key} = ?`);
      const values = keys.map((key) => (key === 'include_rate' ? (fields[key] ? 1 : 0) : fields[key]));
      if (fields.status && fields.status !== load.status) sets.push(fields.status === 'booked' ? 'booked_at = NOW()' : 'booked_at = NULL');
      await conn.query(`UPDATE loads SET ${sets.join(', ')} WHERE id = ?`, [...values, load.id]);
      if (fields.status === 'active' && load.status !== 'active') await conn.query('DELETE FROM carrier_lane_history WHERE load_id = ?', [load.id]);
      await conn.query("INSERT INTO load_events (load_id, user_id, kind, detail) VALUES (?, ?, 'edited', ?)", [
        load.id, userId, `By AI: ${keys.map((key) => LABELS[key] || key).join(', ')}`.slice(0, 500),
      ]);
      await markEdited(conn, [load.id], keys);
      undo.push({ id: load.id, fields: before });
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return { updated: undo.length, undo };
}

module.exports = { preview, applyChanges, cleanFields, FIELDS };
