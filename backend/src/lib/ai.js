// The only place the app talks to an AI model (Google Gemini). Every
// function returns null when AI is off, unconfigured, slow or failing, and
// callers then work exactly as without AI.
const TIMEOUT_MS = 25000;
// Planning changes over hundreds of loads writes a longer answer.
const LONG_TIMEOUT_MS = 60000;
// Tried in order: your GEMINI_MODEL (or 2.5 Flash), then Google's alias for
// its current Flash model, in case the first is retired or not on your key.
const FALLBACK_MODEL = 'gemini-flash-latest';

// Why the last call failed, in words for the person: shown instead of a
// bare "AI did not answer".
let lastProblem = null;
function problem() {
  return lastProblem;
}

function configured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

const PROBLEMS = {
  400: 'Gemini refused the request.',
  401: 'Gemini says the API key is not valid. Check GEMINI_API_KEY in Railway.',
  403: 'Gemini says the API key is not allowed to use this model. Check GEMINI_API_KEY in Railway.',
  402: 'Gemini says the prepaid credit on the Google project of this key is used up. Use a key from a project without billing (free tier) or add credit in Google AI Studio.',
  429: 'The free Gemini limit is used up for now. Try again in a minute.',
};

async function callModel(model, prompt, { json, maxTokens, timeoutMs = TIMEOUT_MS }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const generationConfig = { temperature: 0.2, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) };
  // 2.5 Flash "thinks" first, and its thinking counts against the output
  // limit: with a small limit the answer came back empty. These short jobs
  // need no thinking.
  if (/2\.5-flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig }),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      console.error(`Gemini ${model} error ${res.status}: ${detail}`);
      return { status: res.status, problem: PROBLEMS[res.status] || `Gemini answered with an error (${res.status}).` };
    }
    const data = await res.json();
    const candidate = (data.candidates || [])[0] || {};
    const text = ((candidate.content || {}).parts || []).map((p) => p.text || '').join('').trim();
    if (!text) {
      const why = candidate.finishReason || (data.promptFeedback && data.promptFeedback.blockReason) || 'no text';
      console.error(`Gemini ${model} gave no answer: ${why}`);
      return { problem: why === 'SAFETY' || why === 'PROHIBITED_CONTENT' ? 'Gemini would not answer that.' : 'Gemini sent back an empty answer. Try again.' };
    }
    return { text };
  } catch (err) {
    const slow = err.name === 'AbortError';
    console.error(`Gemini ${model} failed: ${slow ? 'took too long' : err.message}`);
    return { problem: slow ? 'Gemini took too long. Try again.' : 'Could not reach Gemini.' };
  } finally {
    clearTimeout(timer);
  }
}

async function generate(prompt, { json = true, maxTokens = 1024, timeoutMs } = {}) {
  lastProblem = null;
  if (!configured()) {
    lastProblem = 'AI is not set up. Add GEMINI_API_KEY in Railway.';
    return null;
  }
  const first = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const models = first === FALLBACK_MODEL ? [first] : [first, FALLBACK_MODEL];
  let out = null;
  for (const model of models) {
    out = await callModel(model, prompt, { json, maxTokens, timeoutMs });
    // Only a missing or refused model is worth trying the other one for.
    if (out.text || (out.status !== 404 && out.status !== 400)) {
      if (out.text) return finish(out.text, model, json);
      break;
    }
  }
  lastProblem = out.problem;
  return null;
}

function finish(text, model, json) {
  if (!json) return { text, model };
  try {
    return { ...JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')), model };
  } catch {
    console.error('Gemini sent JSON that could not be read');
    lastProblem = 'Gemini sent back something unreadable. Try again.';
    return null;
  }
}

const loadLine = (l) =>
  `#${l.id} load ${l.load_number}: ${l.origin_city}, ${l.origin_state} -> ${l.dest_city}, ${l.dest_state}; pickup ${l.early_pu || '?'}; ${l.equipment || ''}${
    l.comment ? `; notes: ${String(l.comment).replace(/\s+/g, ' ').slice(0, 80)}` : ''
  }`;

const KINDS = ['inquiry', 'marketing', 'notification', 'other'];

// Reads one carrier email: whether it is an inquiry at all, which load it
// is about (from the given active loads), MC, truck, where and when it is
// empty, any rate offered, and the question it asks.
async function readInquiry({ subject, body, from }, loads) {
  const list = loads.slice(0, 250).map(loadLine).join('\n');
  const out = await generate(
    `You read emails that reach a freight broker's inbox. Reply with JSON only:
{"kind": "inquiry"|"marketing"|"notification"|"other", "load_id": number|null, "mc": string|null, "offer": number|null, "truck": string|null, "empty_at": string|null, "question": string|null}
- kind: "inquiry" only when a carrier or dispatcher asks about a load, offers a truck or quotes a rate. "marketing" for newsletters, promotions and product announcements; "notification" for automated system mail (receipts, alerts, tracking); "other" for anything else that is not a carrier asking about freight.
- load_id: the id (the number after #) of the broker's load the email is about, matched by load number, cities, states, dates or equipment, or null if no load fits. Only for an inquiry.
- offer: a rate in dollars the carrier offers, or null.
- question: the carrier's actual question in a few words, or null.
Broker's active loads:
${list}

Email from ${from}
Subject: ${subject}
${String(body || '').slice(0, 3000)}`
  );
  if (!out) return null;
  const ids = new Set(loads.map((l) => l.id));
  const kind = KINDS.includes(out.kind) ? out.kind : null;
  return {
    kind,
    load_id: kind !== 'inquiry' && kind !== null ? null : ids.has(Number(out.load_id)) ? Number(out.load_id) : null,
    mc: out.mc ? String(out.mc).replace(/\D/g, '').slice(0, 10) || null : null,
    offer: Number.isFinite(Number(out.offer)) && Number(out.offer) > 0 ? Math.round(Number(out.offer)) : null,
    truck: out.truck ? String(out.truck).slice(0, 120) : null,
    empty_at: out.empty_at ? String(out.empty_at).slice(0, 160) : null,
    question: out.question ? String(out.question).slice(0, 500) : null,
    model: out.model,
  };
}

// Parts of a planning comment that are for the broker only, whatever AI
// says: penalties, fees, charges, check-in codes, "do not post".
const BROKER_ONLY = /penalt|\bfees?\b|\bfines?\b|charge|\btpf\b|check[\s-]?in|do\s*n[o']?t\s+post|\bpo\s?#|\bref\s?#|contact|\bcall\b/i;

// The comment cut at "/", ";", "|" or line breaks ("1P1D - PICKUP..." stays
// one part: a dash is not a cut).
function commentParts(comment) {
  return String(comment || '')
    .split(/[/;|\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

// A short tag ("PPE", "FOOD GRADE", "15 STRAPS") rather than an instruction.
const isTag = (part) => part.split(/\s+/).length <= 2;

// The reply to a carrier: the load's standard reply exactly as it is,
// followed by what the carrier needs from the planning comment. A part that
// is already an instruction is copied word for word, same capitals ("1P1D -
// PICKUP LOADED DELIVER AND BRING EMPTY"). Short tags are put together in
// one plain sentence ("Requires a food grade trailer and PPE."). Notes for
// the broker only are left out. AI only decides what is for the carrier
// and words the tags; the copied parts never pass through it.
async function draftReply(_email, standardReply, load) {
  const standard = String(standardReply || '').trimEnd();
  const parts = commentParts(load.comment).filter((part) => !BROKER_ONLY.test(part));
  if (!parts.length) return null;
  const numbered = parts.map((part, i) => `${i + 1}. ${part}${isTag(part) ? ' (tag)' : ''}`).join('\n');
  const out = await generate(
    `A freight broker's load has these planning-comment parts, written in shorthand for the broker:
${numbered}
Decide which parts a carrier needs to know to take the load: equipment and trailer needs (food grade, straps, tarps, chains, load bars, team, hazmat, temperature), PPE, picks and drops, lumper, appointments, what the driver must bring or do. Parts for the broker only (penalties, fees, codes, contacts, internal notes) or that you cannot understand are left out.
Reply with JSON only: {"keep": [numbers of the parts NOT marked (tag) to show the carrier], "tags": string|null}
- keep: those parts are shown exactly as written; do not rewrite them.
- tags: the parts marked (tag) that the carrier needs, put together in one short plain sentence, e.g. "PPE" and "FOOD GRADE" become "Requires a food grade trailer and PPE.", "1P1D" becomes "1 pick, 1 drop.", "15 STRAPS" becomes "15 straps needed.". null when none.`,
    { maxTokens: 256 }
  );
  if (!out) return null;
  const keep = new Set((Array.isArray(out.keep) ? out.keep : []).map(Number));
  const kept = parts.filter((part, i) => !isTag(part) && keep.has(i + 1));
  const tags = out.tags ? String(out.tags).trim() : '';
  const lines = [...(tags ? [tags] : []), ...kept];
  if (!lines.length) return null;
  return [standard, ...lines].filter(Boolean).join('\n');
}

// Drafts written an older way are hidden and written again (see
// aiInquiry.js). 4: standard reply + comment parts copied as written.
const DRAFT_VERSION = 4;

// Answers a question about the user's own data from the rows given.
async function answer(question, facts) {
  const out = await generate(
    `Answer the freight broker's question using only these facts from their own data. Be brief and specific; if the facts do not answer it, say so.
Facts (JSON):
${JSON.stringify(facts, (key, value) => (value === null || value === '' ? undefined : value)).slice(0, 200000)}
Question: ${question}`,
    { json: false, maxTokens: 1024 }
  );
  return out ? out.text : null;
}

// Turns "remove the rate on FedEx loads with no target" into a plan: which
// loads change and how. Never changes anything itself; the person sees the
// plan and applies it.
async function planLoadEdits(instruction, loads, { today } = {}) {
  const line = (l) =>
    [
      `#${l.id}`,
      l.load_number,
      `${l.origin_city}, ${l.origin_state} -> ${l.dest_city}, ${l.dest_state}`,
      l.equipment || '',
      `customer ${l.customer || '-'}`,
      `pickup ${l.pickup || '-'}`,
      `target ${l.target_pay ?? '-'}`,
      `rate in replies ${l.include_rate ? 'yes' : 'no'}`,
      `max ${l.max_pay ?? '-'}`,
      l.status,
      l.comment ? `notes ${String(l.comment).replace(/\s+/g, ' ').slice(0, 60)}` : '',
    ].join(' | ');
  const out = await generate(
    `You change a freight broker's loads when asked. Today is ${today}. Reply with JSON only:
{"summary": string, "groups": [{"load_ids": [number], "set": {field: value}}], "delete_ids": [number], "unclear": string|null}
Fields you may set, and their values:
- target_pay: dollars as a number, or null to remove the target rate
- include_rate: true or false (whether replies to carriers show the rate)
- max_pay: dollars or null
- status: "active", "booked" or "covered"
- comment, equipment, weight, commodity, temperature, customer, hold_reason: text or null
- load_type: "contract", "spot" or null
- early_pu, late_pu, early_del, late_del: "YYYY-MM-DD HH:MM" or null
- origin_city, origin_state, dest_city, dest_state: text (state as 2 letters)
Rules:
- Pick loads only by what the request says (lane, customer, equipment, missing target, dates...). Match names loosely: "fedex" is customer "FedEx Supply Chain".
- "Delete the rate" / "remove rates" means target_pay null and include_rate false, not deleting the load. Put load ids in delete_ids only when the request clearly asks to delete loads.
- Group loads that get the same change into one group. A load appears in at most one group.
- If nothing matches, return empty lists and say why in summary. If the request is unclear, say what is unclear in "unclear" and change nothing.
- summary: one short sentence, e.g. "Removes the target rate on 12 FedEx loads that had none."
Request: ${String(instruction).slice(0, 600)}
Loads (id | load number | lane | equipment | customer | pickup | target | rate in replies | max | status | notes):
${loads.map(line).join('\n')}`,
    { maxTokens: 8192, timeoutMs: LONG_TIMEOUT_MS }
  );
  if (!out) return null;
  return {
    summary: out.summary ? String(out.summary).slice(0, 300) : '',
    groups: Array.isArray(out.groups) ? out.groups : [],
    delete_ids: Array.isArray(out.delete_ids) ? out.delete_ids : [],
    unclear: out.unclear ? String(out.unclear).slice(0, 300) : null,
  };
}

module.exports = { configured, problem, readInquiry, draftReply, answer, planLoadEdits, DRAFT_VERSION, commentParts };
