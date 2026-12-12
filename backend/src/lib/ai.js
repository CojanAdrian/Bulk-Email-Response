// The only place the beta talks to an AI model (Google Gemini). Every
// function returns null when AI is off, unconfigured, slow or failing, and
// callers then work exactly as without AI.
const TIMEOUT_MS = 12000;

function configured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

async function generate(prompt, { json = true, maxTokens = 800 } = {}) {
  if (!configured()) return null;
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) },
      }),
    });
    if (!res.ok) {
      console.error('Gemini error', res.status);
      return null;
    }
    const data = await res.json();
    const text = (((data.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '';
    if (!json) return { text: text.trim(), model };
    try {
      return { ...JSON.parse(text), model };
    } catch {
      return null;
    }
  } catch (err) {
    if (err.name !== 'AbortError') console.error('Gemini failed:', err.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const loadLine = (l) =>
  `#${l.id} load ${l.load_number}: ${l.origin_city}, ${l.origin_state} -> ${l.dest_city}, ${l.dest_state}; pickup ${l.early_pu || '?'}; ${l.equipment || ''}`;

// Reads one carrier email: which load it is about (from the given active
// loads), MC, truck, where and when it is empty, any rate offered, and the
// question it asks.
async function readInquiry({ subject, body, from }, loads) {
  const list = loads.slice(0, 250).map(loadLine).join('\n');
  const out = await generate(
    `You read emails from trucking carriers to a freight broker. Reply with JSON only:
{"load_id": number|null, "mc": string|null, "offer": number|null, "truck": string|null, "empty_at": string|null, "question": string|null}
- load_id: the id (the number after #) of the broker's load the email is about, or null if unclear.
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
  return {
    load_id: ids.has(Number(out.load_id)) ? Number(out.load_id) : null,
    mc: out.mc ? String(out.mc).replace(/\D/g, '').slice(0, 10) || null : null,
    offer: Number.isFinite(Number(out.offer)) && Number(out.offer) > 0 ? Math.round(Number(out.offer)) : null,
    truck: out.truck ? String(out.truck).slice(0, 120) : null,
    empty_at: out.empty_at ? String(out.empty_at).slice(0, 160) : null,
    question: out.question ? String(out.question).slice(0, 500) : null,
    model: out.model,
  };
}

// A reply that answers the carrier's actual question, built on the
// standard reply text, never inventing facts the load does not have.
async function draftReply({ subject, body }, standardReply, load, showRate) {
  const out = await generate(
    `You are a freight broker answering a carrier's email. Write the reply body only (no subject, no signature), short and plain.
Start from this standard reply, which lists the load's facts, and keep its lines:
---
${standardReply}
---
${showRate ? `The rate you can offer is $${load.target_pay}. Never offer more.` : 'Do not state any rate; ask what rate they need.'}
Answer the carrier's question if the facts above answer it; if they do not, say you will check. Never invent facts.
Carrier's email:
Subject: ${subject}
${String(body || '').slice(0, 2000)}`,
    { json: false, maxTokens: 500 }
  );
  return out && out.text ? out.text : null;
}

// Answers a question about the user's own data from the rows given.
async function answer(question, facts) {
  const out = await generate(
    `Answer the freight broker's question using only these facts from their own data. Be brief and specific; if the facts do not answer it, say so.
Facts (JSON):
${JSON.stringify(facts).slice(0, 30000)}
Question: ${question}`,
    { json: false, maxTokens: 400 }
  );
  return out ? out.text : null;
}

module.exports = { configured, readInquiry, draftReply, answer };
