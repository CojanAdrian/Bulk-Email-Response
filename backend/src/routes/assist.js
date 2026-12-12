const express = require('express');
const asyncHandler = require('../lib/asyncHandler');
const ai = require('../lib/ai');
const { withCoords } = require('../lib/cityCoords');

// Road miles from the two cities' coordinates, the same estimate the map uses.
function estimateMiles(load) {
  const c = withCoords(load, '');
  const lat1 = Number(c.origin_lat), lng1 = Number(c.origin_lng), lat2 = Number(c.dest_lat), lng2 = Number(c.dest_lng);
  if (![lat1, lng1, lat2, lng2].every(Number.isFinite)) return null;
  const rad = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lng2 - lng1) * rad) / 2) ** 2;
  return Math.round((2 * 3958.8 * Math.asin(Math.sqrt(h)) * 1.17) / 10) * 10;
}
const { composeReply } = require('../lib/replyComposer');
const { fetchInquiryWithLoad } = require('../lib/inquiryQueries');

// AI help (Gemini), follow-ups, saved board views and the weekly report.
// AI only suggests: nothing here sends an email or changes a load.

const VIEW_KEYS = ['status', 'search', 'equipment', 'origin', 'needsRate', 'sort'];

function cleanView(view) {
  const out = {};
  if (!view || typeof view !== 'object') return out;
  for (const key of VIEW_KEYS) {
    if (view[key] === undefined || view[key] === null || view[key] === '') continue;
    out[key] = typeof view[key] === 'boolean' ? view[key] : String(view[key]).slice(0, 80);
  }
  return out;
}

// Monday of the week a day falls in, as YYYY-MM-DD.
function mondayOf(day) {
  const d = new Date(`${day}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().slice(0, 10);
}

function createAssistRouter(pool, wsHub) {
  const router = express.Router();

  async function aiAllowed(userId) {
    if (!ai.configured()) return false;
    const [[row]] = await pool.query('SELECT settings FROM user_settings WHERE user_id = ?', [userId]);
    const settings = row ? (typeof row.settings === 'string' ? JSON.parse(row.settings) : row.settings) : null;
    return !(settings && settings.ai && settings.ai.enabled === false);
  }

  router.get('/status', asyncHandler(async (req, res) => {
    res.json({ configured: ai.configured(), enabled: await aiAllowed(req.session.userId) });
  }));

  // AI reads one carrier email (which load, MC, truck, empty where and when,
  // offer, question) and drafts a reply that answers the question.
  router.post('/inquiries/:id/read', asyncHandler(async (req, res) => {
    const userId = req.session.userId;
    if (!ai.configured()) return res.status(400).json({ error: 'AI is not set up. Add GEMINI_API_KEY in Railway.' });
    if (!(await aiAllowed(userId))) return res.status(400).json({ error: 'AI is turned off in Settings.' });
    const [[inquiry]] = await pool.query('SELECT * FROM email_inquiries WHERE id = ? AND user_id = ?', [req.params.id, userId]);
    if (!inquiry) return res.status(404).json({ error: 'Inquiry not found' });
    const [loads] = await pool.query(
      "SELECT * FROM loads WHERE user_id = ? AND status = 'active' ORDER BY early_pu IS NULL, early_pu",
      [userId]
    );
    const email = { subject: inquiry.subject, body: inquiry.body_snippet, from: inquiry.from_address };
    const read = await ai.readInquiry(email, loads);
    const load = loads.find((l) => l.id === inquiry.matched_load_id) || (read && loads.find((l) => l.id === read.load_id)) || null;
    let draft = null;
    if (load) {
      const standard = load.custom_reply_body || composeReply(load);
      if (standard) draft = await ai.draftReply(email, standard, load, Boolean(load.include_rate) && load.target_pay !== null);
    }
    if (!read && !draft) return res.status(502).json({ error: `${ai.problem() || 'AI did not answer.'} The standard reply is ready to use.` });
    await pool.query(
      `INSERT INTO ai_reads (inquiry_id, load_id, mc, offer, truck, empty_at, question, draft, model) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE load_id = VALUES(load_id), mc = VALUES(mc), offer = VALUES(offer), truck = VALUES(truck),
         empty_at = VALUES(empty_at), question = VALUES(question), draft = VALUES(draft), model = VALUES(model)`,
      [inquiry.id, read?.load_id ?? null, read?.mc ?? null, read?.offer ?? null, read?.truck ?? null, read?.empty_at ?? null, read?.question ?? null, draft, read?.model ?? null]
    );
    const updated = await fetchInquiryWithLoad(pool, inquiry.id);
    if (wsHub) wsHub.emitToUser(userId, 'inquiry:updated', updated);
    res.json(updated);
  }));

  // A question about your own data, answered from your loads, bookings and
  // carriers.
  router.post('/ask', asyncHandler(async (req, res) => {
    const userId = req.session.userId;
    const question = String((req.body && req.body.question) || '').trim().slice(0, 500);
    if (!question) return res.status(400).json({ error: 'Type a question.' });
    if (!ai.configured()) return res.status(400).json({ error: 'AI is not set up. Add GEMINI_API_KEY in Railway.' });
    if (!(await aiAllowed(userId))) return res.status(400).json({ error: 'AI is turned off in Settings.' });
    const [loads] = await pool.query(
      `SELECT load_number, status, origin_city, origin_state, dest_city, dest_state, equipment, weight, commodity, distance, target_pay, max_pay, total_charge,
              customer, DATE_FORMAT(early_pu, '%Y-%m-%d %H:%i') AS pickup, DATE_FORMAT(early_del, '%Y-%m-%d %H:%i') AS delivery,
              DATE_FORMAT(booked_at, '%Y-%m-%d') AS booked
       FROM loads WHERE user_id = ? AND (status = 'active' OR updated_at >= NOW() - INTERVAL 120 DAY)
       ORDER BY updated_at DESC LIMIT 400`,
      [userId]
    );
    const [runs] = await pool.query(
      `SELECT c.company_name AS carrier, c.mc_number AS mc, h.origin_city, h.origin_state, h.dest_city, h.dest_state, h.rate, h.gp,
              DATE_FORMAT(COALESCE(h.ran_at, h.created_at), '%Y-%m-%d') AS day, l.equipment
       FROM carrier_lane_history h JOIN carriers c ON c.id = h.carrier_id LEFT JOIN loads l ON l.id = h.load_id
       WHERE h.user_id = ? ORDER BY COALESCE(h.ran_at, h.created_at) DESC LIMIT 500`,
      [userId]
    );
    const [[waiting]] = await pool.query("SELECT COUNT(*) AS n FROM email_inquiries WHERE user_id = ? AND reply_status = 'pending_review'", [userId]);
    const [[today]] = await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS d");
    // Miles by road (McLeod's distance, else estimated from the two cities),
    // so "longest", "per mile" and similar questions can be answered.
    const facts = loads.map((load) => ({ ...load, miles: Number(load.distance) > 0 ? Math.round(Number(load.distance)) : estimateMiles(load) }));
    for (const load of facts) delete load.distance;
    const text = await ai.answer(question, { today: today.d, waitingInquiries: Number(waiting.n), loads: facts, carrierRuns: runs });
    if (!text) return res.status(502).json({ error: ai.problem() || 'AI did not answer. Try again in a moment.' });
    res.json({ answer: text });
  }));

  // ---- Follow-ups: "call back at 3pm" on a load or carrier ----
  router.get('/follow-ups', asyncHandler(async (req, res) => {
    const [rows] = await pool.query(
      `SELECT f.id, f.load_id, f.carrier_id, f.note, UNIX_TIMESTAMP(f.due_at) AS due_s,
              l.load_number, c.company_name AS carrier_name
       FROM follow_ups f LEFT JOIN loads l ON l.id = f.load_id LEFT JOIN carriers c ON c.id = f.carrier_id
       WHERE f.user_id = ? AND f.done_at IS NULL ORDER BY f.due_at`,
      [req.session.userId]
    );
    // due_at is an exact instant (ISO, UTC) so the browser shows it in its own zone.
    res.json(rows.map(({ due_s: dueS, ...row }) => ({ ...row, due_at: new Date(Number(dueS) * 1000).toISOString() })));
  }));

  router.post('/follow-ups', asyncHandler(async (req, res) => {
    const userId = req.session.userId;
    const note = String((req.body && req.body.note) || '').trim().slice(0, 500);
    const due = new Date(req.body && req.body.due_at);
    if (!note) return res.status(400).json({ error: 'Write what to follow up on.' });
    if (Number.isNaN(due.getTime())) return res.status(400).json({ error: 'Pick when.' });
    const loadId = Number(req.body.load_id) || null;
    const carrierId = Number(req.body.carrier_id) || null;
    if (loadId) {
      const [[load]] = await pool.query('SELECT id FROM loads WHERE id = ? AND user_id = ?', [loadId, userId]);
      if (!load) return res.status(404).json({ error: 'Load not found' });
    }
    if (carrierId) {
      const [[carrier]] = await pool.query('SELECT id FROM carriers WHERE id = ? AND user_id = ?', [carrierId, userId]);
      if (!carrier) return res.status(404).json({ error: 'Carrier not found' });
    }
    // FROM_UNIXTIME and NOW() share the database's zone, so snoozing and
    // listing agree whatever zone the server or the browser is in.
    const [r] = await pool.query('INSERT INTO follow_ups (user_id, load_id, carrier_id, note, due_at) VALUES (?, ?, ?, ?, FROM_UNIXTIME(?))', [
      userId, loadId, carrierId, note, Math.floor(due.getTime() / 1000),
    ]);
    if (loadId) pool.query("INSERT INTO load_events (load_id, user_id, kind, detail) VALUES (?, ?, 'follow-up', ?)", [loadId, userId, note]).catch(() => {});
    if (wsHub) wsHub.emitToUser(userId, 'followups:changed', {});
    res.status(201).json({ id: r.insertId });
  }));

  router.post('/follow-ups/:id/done', asyncHandler(async (req, res) => {
    const [r] = await pool.query('UPDATE follow_ups SET done_at = NOW() WHERE id = ? AND user_id = ?', [req.params.id, req.session.userId]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' });
    if (wsHub) wsHub.emitToUser(req.session.userId, 'followups:changed', {});
    res.json({ ok: true });
  }));

  // Snooze: push it later by some minutes.
  router.post('/follow-ups/:id/snooze', asyncHandler(async (req, res) => {
    const minutes = Math.min(Math.max(Number(req.body && req.body.minutes) || 15, 1), 7 * 24 * 60);
    const [r] = await pool.query('UPDATE follow_ups SET due_at = NOW() + INTERVAL ? MINUTE WHERE id = ? AND user_id = ? AND done_at IS NULL', [minutes, req.params.id, req.session.userId]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Not found' });
    if (wsHub) wsHub.emitToUser(req.session.userId, 'followups:changed', {});
    res.json({ ok: true });
  }));

  // ---- Saved board views ----
  router.get('/views', asyncHandler(async (req, res) => {
    const [rows] = await pool.query('SELECT id, name, view FROM saved_views WHERE user_id = ? ORDER BY id', [req.session.userId]);
    res.json(rows.map((row) => ({ ...row, view: typeof row.view === 'string' ? JSON.parse(row.view) : row.view })));
  }));

  router.post('/views', asyncHandler(async (req, res) => {
    const name = String((req.body && req.body.name) || '').trim().slice(0, 80);
    if (!name) return res.status(400).json({ error: 'Name the view.' });
    const view = cleanView(req.body.view);
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM saved_views WHERE user_id = ?', [req.session.userId]);
    if (n >= 9) return res.status(400).json({ error: 'Nine views at most (one per number key).' });
    const [r] = await pool.query('INSERT INTO saved_views (user_id, name, view) VALUES (?, ?, ?)', [req.session.userId, name, JSON.stringify(view)]);
    res.status(201).json({ id: r.insertId, name, view });
  }));

  router.delete('/views/:id', asyncHandler(async (req, res) => {
    await pool.query('DELETE FROM saved_views WHERE id = ? AND user_id = ?', [req.params.id, req.session.userId]);
    res.json({ ok: true });
  }));

  // ---- Weekly report: Monday to Sunday ----
  router.get('/week', asyncHandler(async (req, res) => {
    const userId = req.session.userId;
    const [[{ today }]] = await pool.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today");
    const asked = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.start || '')) ? req.query.start : today;
    const start = mondayOf(asked);
    const end = new Date(`${start}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 7);
    const endDay = end.toISOString().slice(0, 10);
    const [rows] = await pool.query(
      `SELECT l.id, l.load_number, l.origin_city, l.origin_state, l.dest_city, l.dest_state, l.customer, l.target_pay, l.total_charge,
              DATE_FORMAT(COALESCE(l.booked_at, l.updated_at), '%Y-%m-%d') AS day, h.rate, h.gp, c.company_name AS carrier
       FROM loads l
       LEFT JOIN (SELECT *, ROW_NUMBER() OVER (PARTITION BY load_id ORDER BY created_at DESC) AS rn FROM carrier_lane_history WHERE load_id IS NOT NULL) h
         ON h.load_id = l.id AND h.rn = 1
       LEFT JOIN carriers c ON c.id = h.carrier_id
       WHERE l.user_id = ? AND l.status = 'booked' AND COALESCE(l.booked_at, l.updated_at) >= ? AND COALESCE(l.booked_at, l.updated_at) < ?`,
      [userId, start, endDay]
    );
    const [[replies]] = await pool.query(
      "SELECT COUNT(*) AS n FROM email_inquiries WHERE user_id = ? AND reply_status IN ('sent', 'auto_sent') AND reply_sent_at >= ? AND reply_sent_at < ?",
      [userId, start, endDay]
    );
    const gps = rows.filter((r) => r.gp !== null).map((r) => Number(r.gp));
    const group = (keyOf) => {
      const map = new Map();
      for (const r of rows) {
        const key = keyOf(r);
        if (!key) continue;
        const e = map.get(key) || { name: key, loads: 0, gp: 0 };
        e.loads += 1;
        e.gp += r.gp !== null ? Number(r.gp) : 0;
        map.set(key, e);
      }
      return [...map.values()].sort((a, b) => b.gp - a.gp || b.loads - a.loads).slice(0, 5);
    };
    const days = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(`${start}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      const day = d.toISOString().slice(0, 10);
      const dayRows = rows.filter((r) => r.day === day);
      days.push({ day, booked: dayRows.length, gp: dayRows.reduce((sum, r) => sum + (r.gp !== null ? Number(r.gp) : 0), 0) });
    }
    res.json({
      start,
      end: endDay,
      booked: rows.length,
      gp: gps.reduce((a, b) => a + b, 0),
      gpLogged: gps.length,
      avgGp: gps.length ? Math.round(gps.reduce((a, b) => a + b, 0) / gps.length) : null,
      replies: Number(replies.n),
      days,
      lanes: group((r) => (r.origin_city && r.dest_city ? `${r.origin_city}, ${r.origin_state} → ${r.dest_city}, ${r.dest_state}` : null)),
      carriers: group((r) => r.carrier),
      customers: group((r) => r.customer),
    });
  }));

  return router;
}

module.exports = { createAssistRouter, mondayOf };
