const express = require('express');
const asyncHandler = require('../lib/asyncHandler');
const { getAccessToken } = require('../lib/googleOAuth');
const { sendReply } = require('../lib/gmailClient');
const { signedReplyFor } = require('../lib/signature');

// Emailing a load to the carriers found for it on DAT ("Find trucks on
// DAT"). One email goes from the connected Gmail to yourself with every
// carrier in Bcc, signed with the Gmail signature. Each carrier is
// remembered, so a reply becomes an inquiry about this load (see
// emailPoller) and nobody is emailed twice about the same load.

const MAX_PER_SEND = 100;
const EMAIL_RE = /^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/;

function createOffersRouter(pool) {
  const router = express.Router();

  async function ownLoad(req, loadId) {
    const [rows] = await pool.query('SELECT * FROM loads WHERE id = ?', [loadId]);
    const load = rows[0];
    if (!load) return null;
    if (req.session.role !== 'admin' && load.user_id !== req.session.userId) return null;
    return load;
  }

  // Who has already been emailed about a load.
  router.get('/', asyncHandler(async (req, res) => {
    const loadId = Number(req.query.load_id);
    if (!loadId) return res.status(400).json({ error: 'load_id is required' });
    if (!(await ownLoad(req, loadId))) return res.status(404).json({ error: 'Load not found' });
    const [rows] = await pool.query(
      'SELECT email, carrier_name, carrier_mc, sent_at FROM carrier_offers WHERE load_id = ? ORDER BY sent_at DESC',
      [loadId]
    );
    return res.json(rows);
  }));

  router.post('/', asyncHandler(async (req, res) => {
    const { load_id: loadId, subject, body, recipients } = req.body || {};
    const load = await ownLoad(req, Number(loadId));
    if (!load) return res.status(404).json({ error: 'Load not found' });
    if (!subject || !String(subject).trim()) return res.status(400).json({ error: 'A subject is required.' });
    if (!body || !String(body).trim()) return res.status(400).json({ error: 'The email cannot be empty.' });
    if (!Array.isArray(recipients) || recipients.length === 0) return res.status(400).json({ error: 'Pick at least one carrier.' });
    if (recipients.length > MAX_PER_SEND) return res.status(400).json({ error: `At most ${MAX_PER_SEND} carriers at a time.` });

    const [accounts] = await pool.query('SELECT * FROM email_accounts WHERE user_id = ?', [req.session.userId]);
    const account = accounts[0];
    if (!account) return res.status(400).json({ error: 'Connect Gmail first.' });

    const [sentRows] = await pool.query('SELECT email FROM carrier_offers WHERE load_id = ?', [load.id]);
    const alreadySent = new Set(sentRows.map((row) => row.email.toLowerCase()));

    const accessToken = await getAccessToken(account.refresh_token);
    const signed = await signedReplyFor(account, accessToken, String(body).trim());
    const results = [];
    const toSend = [];
    for (const recipient of recipients) {
      const email = String(recipient?.email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(email)) {
        results.push({ email, ok: false, error: 'Not a valid email address.' });
      } else if (alreadySent.has(email)) {
        results.push({ email, ok: false, skipped: true, error: 'Already emailed about this load.' });
      } else if (!toSend.some((r) => r.email === email)) {
        toSend.push({ email, name: recipient.name || null, mc: recipient.mc || null });
      }
    }
    if (toSend.length) {
      // One email to yourself with every carrier in Bcc: nobody sees the others.
      let sent = null;
      let sendError = null;
      try {
        sent = await sendReply(accessToken, {
          to: account.gmail_address,
          bcc: toSend.map((r) => r.email),
          subject: String(subject).trim(),
          body: signed.text,
          html: signed.html,
        });
      } catch (err) {
        sendError = err;
      }
      if (sendError) {
        for (const r of toSend) results.push({ email: r.email, ok: false, error: sendError.message || 'Could not send.' });
      } else {
        // The email went out: every carrier counts as emailed even if
        // saving the list fails, so nobody is reported "failed" (and then
        // emailed again) after all.
        for (const r of toSend) {
          try {
            await pool.query(
              `INSERT INTO carrier_offers (user_id, load_id, email, carrier_name, carrier_mc, gmail_thread_id, gmail_message_id)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
              [req.session.userId, load.id, r.email, r.name, r.mc, sent?.threadId || null, sent?.id || null]
            );
          } catch (err) {
            console.error(`Trucks on DAT: emailed ${r.email} but could not save it:`, err);
          }
          results.push({ email: r.email, ok: true });
        }
        pool.query("INSERT INTO load_events (load_id, user_id, kind, detail) VALUES (?, ?, 'offered', ?)", [load.id, req.session.userId, `Emailed ${toSend.length} carrier${toSend.length === 1 ? '' : 's'} from DAT`]).catch(() => {});
      }
    }
    return res.json({ results, sent: results.filter((r) => r.ok).length });
  }));

  return router;
}

module.exports = { createOffersRouter };
