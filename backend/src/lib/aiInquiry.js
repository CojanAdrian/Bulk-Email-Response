const ai = require('./ai');
const { composeReply } = require('./replyComposer');
const { fetchInquiryWithLoad } = require('./inquiryQueries');

// Tiers where the app already knows the load for sure: AI is not asked.
const SURE_TIERS = new Set(['load_number', 'offer', 'manual']);

async function aiAllowed(pool, userId) {
  if (!ai.configured()) return false;
  const [[row]] = await pool.query('SELECT settings FROM user_settings WHERE user_id = ?', [userId]);
  const settings = row ? (typeof row.settings === 'string' ? JSON.parse(row.settings) : row.settings) : null;
  return !(settings && settings.ai && settings.ai.enabled === false);
}

// AI reads one inquiry and keeps what it found (ai_reads). Then:
// - an email AI says is not an inquiry (marketing, notifications...) is
//   set aside as rejected, when the app was not sure of its load (auto only);
// - an inquiry the app could not match gets AI's load, waiting for review
//   with the standard reply. AI matches are never sent on their own.
// Returns the inquiry as the list shows it, or null when AI did not answer.
async function readWithAi(pool, inquiry, { auto = false } = {}) {
  const [loads] = await pool.query(
    "SELECT * FROM loads WHERE user_id = ? AND status = 'active' ORDER BY early_pu IS NULL, early_pu",
    [inquiry.user_id]
  );
  const email = { subject: inquiry.subject, body: inquiry.body_snippet, from: inquiry.from_address };
  const read = await ai.readInquiry(email, loads);
  const notInquiry = Boolean(read && read.kind && read.kind !== 'inquiry');
  const aiLoad = read && read.load_id ? loads.find((l) => l.id === read.load_id) || null : null;
  const load = loads.find((l) => l.id === inquiry.matched_load_id) || aiLoad;

  let draft = null;
  if (load && !notInquiry) {
    const standard = load.custom_reply_body || composeReply(load);
    if (standard) draft = await ai.draftReply(email, standard, load, Boolean(load.include_rate) && load.target_pay !== null);
  }
  if (!read && !draft) return null;

  await pool.query(
    `INSERT INTO ai_reads (inquiry_id, load_id, mc, offer, truck, empty_at, question, draft, model, kind, draft_v) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE load_id = VALUES(load_id), mc = VALUES(mc), offer = VALUES(offer), truck = VALUES(truck),
       empty_at = VALUES(empty_at), question = VALUES(question), draft = VALUES(draft), model = VALUES(model), kind = VALUES(kind), draft_v = VALUES(draft_v)`,
    [inquiry.id, read?.load_id ?? null, read?.mc ?? null, read?.offer ?? null, read?.truck ?? null, read?.empty_at ?? null, read?.question ?? null, draft, read?.model ?? null, read?.kind ?? null, draft ? ai.DRAFT_VERSION : null]
  );

  const open = inquiry.reply_status === 'none' || inquiry.reply_status === 'pending_review';
  if (open && notInquiry && auto && !SURE_TIERS.has(inquiry.match_tier)) {
    await pool.query("UPDATE email_inquiries SET reply_status = 'rejected' WHERE id = ?", [inquiry.id]);
  } else if (open && !notInquiry && aiLoad && !inquiry.matched_load_id) {
    const body = aiLoad.custom_reply_body || composeReply(aiLoad);
    await pool.query(
      "UPDATE email_inquiries SET matched_load_id = ?, status = 'matched', reply_status = 'pending_review', reply_body = ? WHERE id = ?",
      [aiLoad.id, body, inquiry.id]
    );
  }
  return fetchInquiryWithLoad(pool, inquiry.id);
}

// After each Gmail check: AI reads the newest few inquiries the app was not
// sure about and has not shown to AI yet. A few per check keeps within the
// free Gemini limit; the rest follow on the next checks. Runs beside the
// check, never holding it up, one batch per person at a time.
const AUTO_BATCH = 3;
const busy = new Set();

async function readUnsureInquiries(pool, userId, wsHub) {
  if (busy.has(userId)) return 0;
  busy.add(userId);
  try {
    if (!(await aiAllowed(pool, userId))) return 0;
    const [rows] = await pool.query(
      `SELECT ei.* FROM email_inquiries ei LEFT JOIN ai_reads ai ON ai.inquiry_id = ei.id
       WHERE ei.user_id = ? AND ei.reply_status IN ('none', 'pending_review') AND ei.received_at >= NOW() - INTERVAL 3 DAY
         AND ((ai.inquiry_id IS NULL AND ei.match_tier NOT IN ('load_number', 'offer', 'manual'))
           OR (ai.draft IS NOT NULL AND (ai.draft_v IS NULL OR ai.draft_v < ?) AND ei.reply_status = 'pending_review'))
       ORDER BY ei.received_at DESC LIMIT ?`,
      [userId, ai.DRAFT_VERSION, AUTO_BATCH]
    );
    let done = 0;
    for (const inquiry of rows) {
      const updated = await readWithAi(pool, inquiry, { auto: true });
      if (!updated) break; // AI is failing or out of quota: try again next check
      done += 1;
      if (wsHub) wsHub.emitToUser(userId, 'inquiry:updated', updated);
    }
    return done;
  } finally {
    busy.delete(userId);
  }
}

module.exports = { aiAllowed, readWithAi, readUnsureInquiries, SURE_TIERS };
