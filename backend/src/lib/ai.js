// The only place the beta talks to an AI model (Google Gemini). Every
// function returns null when AI is off, unconfigured, slow or failing, and
// callers then work exactly as without AI.
const TIMEOUT_MS = 25000;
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

async function callModel(model, prompt, { json, maxTokens }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const generationConfig = { temperature: 0.2, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) };
  // 2.5 Flash "thinks" first, and its thinking counts against the output
  // limit: with a small limit the answer came back empty. These short jobs
  // need no thinking.
  if (/2\.5-flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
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

async function generate(prompt, { json = true, maxTokens = 1024 } = {}) {
  lastProblem = null;
  if (!configured()) {
    lastProblem = 'AI is not set up. Add GEMINI_API_KEY in Railway.';
    return null;
  }
  const first = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const models = first === FALLBACK_MODEL ? [first] : [first, FALLBACK_MODEL];
  let out = null;
  for (const model of models) {
    out = await callModel(model, prompt, { json, maxTokens });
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

// A reply that answers the carrier's actual question, built on the
// standard reply text plus the load's planning comment (lumper, straps,
// tarps and the like), never inventing facts the load does not have.
async function draftReply({ subject, body }, standardReply, load, showRate) {
  const notes = load.comment ? String(load.comment).trim().slice(0, 600) : '';
  const out = await generate(
    `You are a freight broker answering a carrier's email. Write the reply body only (no subject, no signature), short and plain.
Start from this standard reply, which lists the load's facts, and keep its lines:
---
${standardReply}
---
${
  notes
    ? `The load's planning comment, in the broker's shorthand: "${notes}"
Add what a carrier needs to know from it (stops, lumper and who pays it, straps, tarps, team, hazmat, appointments, equipment needs) as short plain lines after the facts. Spell out shorthand you are sure of (1p1d = 1 pick, 1 drop; LUMP = lumper); keep anything unclear exactly as written. Leave out notes that are only for the broker.
`
    : ''
}${showRate ? `The rate you can offer is $${load.target_pay}. Never offer more.` : 'Do not state any rate; ask what rate they need.'}
Answer the carrier's question if the facts above answer it; if they do not, say you will check. Never invent facts.
Carrier's email:
Subject: ${subject}
${String(body || '').slice(0, 2000)}`,
    { json: false, maxTokens: 1024 }
  );
  return out && out.text ? out.text : null;
}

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

module.exports = { configured, problem, readInquiry, draftReply, answer };
