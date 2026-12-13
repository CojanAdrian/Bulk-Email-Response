const express = require('express');
const asyncHandler = require('../lib/asyncHandler');
const { replySubject } = require('../lib/replySubject');
const { getAccessToken } = require('../lib/googleOAuth');
const { sendReply, markMessageRead } = require('../lib/gmailClient');
const { signedReplyFor } = require('../lib/signature');
const { composeReply } = require('../lib/replyComposer');
const { INQUIRY_JOIN_FIELDS, INQUIRY_JOINS, attachLiveReplyBody, fetchInquiryWithLoad } = require('../lib/inquiryQueries');


function createInquiriesRouter(pool, wsHub) {
  const router = express.Router();

  router.get('/', asyncHandler(async (req, res) => {
    const { reply_status, order } = req.query;
    // At most this many rows; the full history can be thousands.
    const limit = Math.min(Math.max(Number(req.query.limit) || 0, 0), 1000);
    const params = [req.session.userId];
    let sql = `
      SELECT ei.*, ${INQUIRY_JOIN_FIELDS}
      FROM email_inquiries ei ${INQUIRY_JOINS}
      WHERE ei.user_id = ?`;
    if (reply_status) {
      sql += ' AND ei.reply_status = ?';
      params.push(reply_status);
    }
    // A waiting inquiry about a load that is covered, booked or deleted
    // cannot be answered any more, so it leaves the queue (it stays in the
    // full history).
    if (reply_status === 'pending_review') {
      sql += " AND (ei.matched_load_id IS NULL OR l.status = 'active')";
    }
    // The review queue (a work queue) requests oldest-first so the most
    // overdue inquiry sorts to the top; every other caller (the inquiry
    // log) keeps the default newest-first, since that's a log meant to be
    // read most-recent-first.
    sql += order === 'oldest' ? ' ORDER BY ei.received_at ASC, ei.id ASC' : ' ORDER BY ei.received_at DESC, ei.id DESC';
    if (limit > 0) {
      sql += ' LIMIT ?';
      params.push(limit);
    }
    const [rows] = await pool.query(sql, params);
    res.json(rows.map(attachLiveReplyBody));
  }));

  // Shared by POST /:id/send and POST /bulk-send so both go through the
  // exact same validation/signature/send/mark-read/persist sequence --
  // bulk-send just calls this once per selected inquiry, tolerating one
  // item's failure without aborting the rest of the batch.
  async function sendOneInquiry(userId, id, bodyOverride) {
    const [rows] = await pool.query('SELECT * FROM email_inquiries WHERE id = ? AND user_id = ?', [id, userId]);
    const inquiry = rows[0];
    if (!inquiry) {
      throw Object.assign(new Error('Inquiry not found'), { status: 404 });
    }
    if (inquiry.reply_status !== 'pending_review') {
      throw Object.assign(new Error('Inquiry is not pending review'), { status: 400 });
    }

    // The account it came in on, or the one connected now (disconnecting
    // and connecting Gmail again gives the account a new id).
    let [accountRows] = await pool.query('SELECT * FROM email_accounts WHERE id = ?', [inquiry.email_account_id]);
    if (accountRows.length === 0) [accountRows] = await pool.query('SELECT * FROM email_accounts WHERE user_id = ? LIMIT 1', [userId]);
    if (accountRows.length === 0) {
      throw Object.assign(new Error('Gmail account is no longer connected'), { status: 400 });
    }

    const draftBody = bodyOverride || inquiry.reply_body;
    if (!draftBody || !draftBody.trim()) {
      throw Object.assign(new Error('Reply body cannot be empty.'), { status: 400 });
    }

    // Claim the reply before sending: a second click, a second tab or a
    // retried request finds the claim and stops, so a carrier never gets
    // the same reply twice. Only a send that failed may be tried again.
    try {
      await pool.query("INSERT INTO send_claims (inquiry_id, user_id, state) VALUES (?, ?, 'sending')", [inquiry.id, userId]);
    } catch (err) {
      if (err.code !== 'ER_DUP_ENTRY') throw err;
      const [[claim]] = await pool.query('SELECT state FROM send_claims WHERE inquiry_id = ?', [inquiry.id]);
      if (claim && claim.state === 'sent') {
        // Sent earlier but not recorded on the inquiry: record it now.
        await pool.query("UPDATE email_inquiries SET reply_status = 'sent', reply_sent_at = COALESCE(reply_sent_at, NOW()) WHERE id = ?", [inquiry.id]);
        throw Object.assign(new Error('This reply was already sent.'), { status: 409 });
      }
      const [retry] = await pool.query("UPDATE send_claims SET state = 'sending', error = NULL WHERE inquiry_id = ? AND state = 'failed'", [inquiry.id]);
      if (!retry.affectedRows) throw Object.assign(new Error('This reply is already being sent.'), { status: 409 });
    }

    let body;
    let accessToken;
    try {
      accessToken = await getAccessToken(accountRows[0].refresh_token);
      const signed = await signedReplyFor(accountRows[0], accessToken, draftBody);
      body = signed.text;
      await sendReply(accessToken, {
        to: inquiry.from_address,
        subject: replySubject(inquiry.subject),
        body,
        html: signed.html,
        threadId: inquiry.gmail_thread_id,
        inReplyToMessageId: inquiry.gmail_in_reply_to,
      });
    } catch (err) {
      await pool.query("UPDATE send_claims SET state = 'failed', error = ? WHERE inquiry_id = ?", [String(err.message || err).slice(0, 500), inquiry.id]);
      throw err;
    }
    // Recorded as sent first, so even if the next steps fail it is never
    // sent again.
    await pool.query("UPDATE send_claims SET state = 'sent' WHERE inquiry_id = ?", [inquiry.id]);

    // Best-effort -- the reply itself already went out, so a failure here
    // (e.g. a transient Gmail API error) shouldn't roll that back or block
    // the response. It just means the inbox keeps showing it as unread.
    try {
      await markMessageRead(accessToken, inquiry.gmail_message_id);
    } catch (err) {
      console.error(`Failed to mark message ${inquiry.gmail_message_id} as read:`, err);
    }

    await pool.query(
      "UPDATE email_inquiries SET reply_status = 'sent', reply_body = ?, reply_sent_at = NOW() WHERE id = ?",
      [body, inquiry.id]
    );
    if (inquiry.matched_load_id) {
      pool.query("INSERT INTO load_events (load_id, user_id, kind, detail) VALUES (?, ?, 'replied', ?)", [inquiry.matched_load_id, userId, String(inquiry.from_address || '').slice(0, 200)]).catch(() => {});
    }

    const updated = await fetchInquiryWithLoad(pool, inquiry.id);
    if (wsHub) wsHub.emitToUser(userId, 'inquiry:updated', updated);
    return updated;
  }

  router.post('/:id/send', asyncHandler(async (req, res) => {
    try {
      const updated = await sendOneInquiry(req.session.userId, req.params.id, req.body && req.body.body);
      res.json(updated);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  }));

  // Sends a batch of selected review-queue inquiries in one request, so the
  // user doesn't have to click Send on each one individually. Each item can
  // carry its own edited draft text (bodyOverride) the same way a single
  // send does; one item failing (already sent, blank body, etc.) doesn't
  // block the rest of the batch -- the per-item result reports it instead.
  router.post('/bulk-send', asyncHandler(async (req, res) => {
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'items must be a non-empty array' });
    }
    const results = [];
    for (const item of items) {
      const id = item && item.id;
      try {
        const updated = await sendOneInquiry(req.session.userId, id, item && item.body);
        results.push({ id, ok: true, inquiry: updated });
      } catch (err) {
        results.push({ id, ok: false, error: err.message });
      }
    }
    res.json({ results });
  }));

  router.post('/:id/reject', asyncHandler(async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM email_inquiries WHERE id = ? AND user_id = ?', [req.params.id, req.session.userId]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Inquiry not found' });
    }
    if (rows[0].reply_status !== 'pending_review') {
      return res.status(400).json({ error: 'Inquiry is not pending review' });
    }

    await pool.query("UPDATE email_inquiries SET reply_status = 'rejected' WHERE id = ?", [req.params.id]);
    const updated = await fetchInquiryWithLoad(pool, req.params.id);
    if (wsHub) wsHub.emitToUser(req.session.userId, 'inquiry:updated', updated);
    res.json(updated);
  }));

  // Re-assigns an inquiry to a different load than whichever tier picked
  // -- the automatic matcher (see matchingEngine.js) is a heuristic and
  // sometimes picks wrong; this is how a human corrects it. 'manual' marks
  // the correction as known-correct, distinct from every automatic tier.
  router.patch('/:id/match', asyncHandler(async (req, res) => {
    const [rows] = await pool.query('SELECT * FROM email_inquiries WHERE id = ? AND user_id = ?', [req.params.id, req.session.userId]);
    const inquiry = rows[0];
    if (!inquiry) {
      return res.status(404).json({ error: 'Inquiry not found' });
    }
    // Waiting ones, and ones that matched no load (never sent or set aside).
    if (inquiry.reply_status !== 'pending_review' && inquiry.reply_status !== 'none') {
      return res.status(400).json({ error: 'Inquiry is not pending review' });
    }

    const { matched_load_id } = req.body;
    let loadId = null;
    let load = null;
    if (matched_load_id !== null && matched_load_id !== undefined) {
      const [loadRows] = await pool.query('SELECT * FROM loads WHERE id = ? AND user_id = ?', [matched_load_id, req.session.userId]);
      if (loadRows.length === 0) {
        return res.status(404).json({ error: 'Load not found' });
      }
      loadId = loadRows[0].id;
      load = loadRows[0];
    }

    const matchTier = loadId ? 'manual' : 'none';
    const status = loadId ? 'matched' : 'needs_review';
    // Picking a load for an unmatched email puts it in Waiting with that
    // load's reply.
    const replyStatus = loadId ? 'pending_review' : inquiry.reply_status;
    const replyBody = load ? load.custom_reply_body || composeReply(load) : inquiry.reply_body;
    await pool.query(
      'UPDATE email_inquiries SET matched_load_id = ?, match_tier = ?, status = ?, reply_status = ?, reply_body = ? WHERE id = ?',
      [loadId, matchTier, status, replyStatus, replyBody, req.params.id]
    );
    // AI's draft was written for the old load: it must not come back.
    await pool.query('UPDATE ai_reads SET draft = NULL, load_id = NULL WHERE inquiry_id = ?', [req.params.id]);

    const updated = await fetchInquiryWithLoad(pool, req.params.id);
    if (wsHub) wsHub.emitToUser(req.session.userId, 'inquiry:updated', updated);
    res.json(updated);
  }));

  // Bulk-rejects a batch of selected review-queue inquiries. Scoped to
  // pending_review the same way the single reject route is -- an id that's
  // already sent/rejected, or belongs to another user, is silently left
  // alone rather than erroring out the whole batch.
  router.post('/bulk-reject', asyncHandler(async (req, res) => {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'ids must be a non-empty array' });
    }
    const placeholders = ids.map(() => '?').join(', ');
    await pool.query(
      `UPDATE email_inquiries SET reply_status = 'rejected'
       WHERE id IN (${placeholders}) AND user_id = ? AND reply_status = 'pending_review'`,
      [...ids, req.session.userId]
    );
    const [updatedRows] = await pool.query(
      `SELECT * FROM email_inquiries WHERE id IN (${placeholders}) AND user_id = ?`,
      [...ids, req.session.userId]
    );
    if (wsHub) {
      updatedRows.forEach((row) => wsHub.emitToUser(req.session.userId, 'inquiry:updated', row));
    }
    res.json({ updated: updatedRows.filter((row) => row.reply_status === 'rejected').length });
  }));

  return router;
}

module.exports = createInquiriesRouter;
