// Where in the carrier's email did each thing AI read come from? AI only
// gives values (MC, offer, truck, empty at, question), so we look for each
// one in the subject and body ourselves. Something we cannot find there is
// marked "not in email": AI guessed it, so check it before you trust it.

const STOP = new Set(['at', 'in', 'on', 'the', 'and', 'or', 'of', 'to', 'by', 'a', 'an', 'is', 'empty', 'truck', 'mc']);

function words(value) {
  return (String(value).toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length >= 2 && !STOP.has(w));
}

function findMc(text, mc) {
  const digits = String(mc).replace(/\D/g, '').replace(/^0+/, '');
  if (!digits) return null;
  const match = new RegExp(`(?:\\b(?:mc|m\\.c\\.)\\s*#?\\s*:?\\s*)?0*${digits}(?!\\d)`, 'i').exec(text);
  return match ? [match.index, match.index + match[0].length] : null;
}

function findMoney(text, amount) {
  const target = Number(amount);
  if (!target) return null;
  const re = /\$?\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k\b)?/gi;
  let match;
  while ((match = re.exec(text))) {
    let value = Number(match[1].replace(/,/g, '') + (match[2] ? `.${match[2]}` : ''));
    if (match[3]) value *= 1000;
    if (Math.abs(value - target) < 1) {
      const raw = match[0].replace(/\s+$/, '');
      return [match.index, match.index + raw.length];
    }
  }
  return null;
}

// The tightest stretch of the text holding most of the value's words.
function findWords(text, value) {
  const wanted = [...new Set(words(value))];
  if (!wanted.length) return null;
  const lower = text.toLowerCase();
  const hits = [];
  for (const word of wanted) {
    const re = new RegExp(`(?<![a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'g');
    let m;
    while ((m = re.exec(lower))) hits.push({ word, start: m.index, end: m.index + word.length });
  }
  if (!hits.length) return null;
  hits.sort((a, b) => a.start - b.start);
  let best = null;
  for (let i = 0; i < hits.length; i += 1) {
    const seen = new Set();
    let end = hits[i].end;
    for (let j = i; j < hits.length && hits[j].start - hits[i].start < 48; j += 1) {
      seen.add(hits[j].word);
      end = Math.max(end, hits[j].end);
    }
    const score = seen.size;
    if (!best || score > best.score || (score === best.score && end - hits[i].start < best.end - best.start)) {
      best = { score, start: hits[i].start, end };
    }
  }
  if (best.score < Math.ceil(wanted.length / 2)) return null;
  return [best.start, best.end];
}

function findQuestion(text) {
  const match = /[^.!?\n]*\?/.exec(text);
  if (!match) return null;
  const lead = match[0].length - match[0].trimStart().length;
  return [match.index + lead, match.index + match[0].length];
}

export const SOURCE_KINDS = [
  { key: 'mc', label: 'MC', colour: 'var(--color-accent)' },
  { key: 'offer', label: 'Offer', colour: 'var(--color-success)' },
  { key: 'truck', label: 'Truck', colour: 'var(--color-accent-2)' },
  { key: 'emptyAt', label: 'Empty', colour: 'var(--color-info)' },
  { key: 'question', label: 'Asks', colour: 'var(--color-tag)' },
];

const FINDERS = {
  mc: findMc,
  offer: findMoney,
  truck: findWords,
  emptyAt: findWords,
  question: (text) => findQuestion(text),
};

// Returns one entry per field AI filled: { key, label, colour, value,
// where: 'body' | 'subject' | null, range: [start, end] | null }.
// Ranges in the same text never overlap (a later one is dropped to "found
// but not marked" rather than drawn over another).
export function locateSources(read, { subject = '', body = '' } = {}) {
  if (!read) return [];
  const taken = { body: [], subject: [] };
  const out = [];
  for (const kind of SOURCE_KINDS) {
    const value = read[kind.key];
    if (value === null || value === undefined || value === '') continue;
    let where = null;
    let range = null;
    for (const [name, text] of [['body', body], ['subject', subject]]) {
      const found = text ? FINDERS[kind.key](text, value) : null;
      if (found) {
        where = name;
        range = taken[name].some(([s, e]) => found[0] < e && s < found[1]) ? null : found;
        if (range) taken[name].push(range);
        break;
      }
    }
    out.push({ ...kind, value, where, range });
  }
  return out;
}
