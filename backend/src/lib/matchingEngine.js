const STATE_NAMES = {
  al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california',
  co: 'colorado', ct: 'connecticut', de: 'delaware', fl: 'florida', ga: 'georgia',
  hi: 'hawaii', id: 'idaho', il: 'illinois', in: 'indiana', ia: 'iowa',
  ks: 'kansas', ky: 'kentucky', la: 'louisiana', me: 'maine', md: 'maryland',
  ma: 'massachusetts', mi: 'michigan', mn: 'minnesota', ms: 'mississippi', mo: 'missouri',
  mt: 'montana', ne: 'nebraska', nv: 'nevada', nh: 'new hampshire', nj: 'new jersey',
  nm: 'new mexico', ny: 'new york', nc: 'north carolina', nd: 'north dakota', oh: 'ohio',
  ok: 'oklahoma', or: 'oregon', pa: 'pennsylvania', ri: 'rhode island', sc: 'south carolina',
  sd: 'south dakota', tn: 'tennessee', tx: 'texas', ut: 'utah', vt: 'vermont',
  va: 'virginia', wa: 'washington', wv: 'west virginia', wi: 'wisconsin', wy: 'wyoming',
};

function normalizeText(s) {
  return String(s || '').toLowerCase();
}

// State abbreviations are matched case-sensitively against the ORIGINAL text (not
// lowercased) because many abbreviations collide with common English words when
// lowercased -- "hi" (Hawaii), "in" (Indiana), "or" (Oregon), "me" (Maine), "ok"
// (Oklahoma), "pa" (Pennsylvania), "la" (Louisiana), "ma" (Massachusetts), "co"
// (Colorado). A carrier writing "Hi, do you have anything?" or "this or that" should
// not spuriously match a Hawaii/Oregon load. People do write state abbreviations in
// caps ("TX", "GA") when referring to a state, so requiring uppercase is a reliable
// signal. Full state names ("Texas", "Georgia") don't collide with common words, so
// those stay case-insensitive.
// Abbreviations that are also everyday words. In caps they still mean a
// state ("anything in HI?"), but not inside an all-caps line such as a
// newsletter headline ("WEBSITES OR APPS"), where every word is in caps.
const WORD_LIKE_STATES = new Set(['AL', 'CO', 'DE', 'HI', 'ID', 'IN', 'LA', 'MA', 'ME', 'MI', 'MS', 'MT', 'NE', 'OH', 'OK', 'OR', 'PA']);

function textMentionsState(originalText, stateAbbr) {
  if (!stateAbbr) return false;
  const text = String(originalText || '');
  const abbrUpper = String(stateAbbr).toUpperCase();
  const pattern = new RegExp(`(^|[^A-Za-z0-9])${abbrUpper}(?![A-Za-z0-9])`, 'g');
  let match;
  while ((match = pattern.exec(text))) {
    if (!WORD_LIKE_STATES.has(abbrUpper)) return true;
    const start = match.index + match[1].length;
    // "Dallas, OK" is always a state.
    if (/,\s*$/.test(text.slice(Math.max(0, start - 3), start))) return true;
    const before = text.slice(0, start).match(/([A-Za-z]{2,})[^A-Za-z]*$/);
    const after = text.slice(start + abbrUpper.length).match(/^[^A-Za-z]*([A-Za-z]{2,})/);
    const shouting = (word) => word && word === word.toUpperCase();
    if (!(shouting(before && before[1]) && shouting(after && after[1])) && !(shouting(before && before[1]) && !after) && !(!before && shouting(after && after[1]))) return true;
  }
  const fullName = STATE_NAMES[abbrUpper.toLowerCase()];
  return fullName ? containsWords(text, fullName) : false;
}

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whole words only: "Ada" is not in "Canada", "Troy" is not in "destroy".
function containsWords(text, phrase) {
  if (!phrase) return false;
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(String(phrase).toLowerCase().trim())}(?![a-z0-9])`).test(normalizeText(text));
}

// A load number counts only as a whole token, so "4521" is not found
// inside a phone number, ZIP or MC number such as 1452199.
function findLoadNumberMatch(text, loads) {
  return loads.find((load) => load.load_number && String(load.load_number).trim().length >= 3 && containsWords(text, String(load.load_number).trim()));
}

// Matches an explicit reference-style number -- "REF 0084341", "Ref#123456",
// "Order #123456", "Load# 4521", "PRO 632628" -- regardless of whether it
// resolves to a load we have. Used to detect when a carrier is clearly
// asking about one specific, numbered load rather than a lane in general.
const REFERENCE_KEYWORD_PATTERN = /\b(?:ref|reference|order|load|pro)\s*#?\s*:?\s*(\d{4,})\b/i;

function mentionsExplicitReferenceNumber(text) {
  return REFERENCE_KEYWORD_PATTERN.test(String(text || ''));
}

// Requires BOTH ends of the route to be confirmed in the text -- an inquiry
// that names one specific origin and one specific destination must match a
// load on both, not just one. A destination-only match against a load whose
// origin is nowhere close to (or outright contradicted by) the text mentioned
// is not the same load, even if the two happen to share a city/state on one
// end -- see the matchingEngine tests for the real example that motivated this.
function findCityStateMatches(text, loads) {
  return loads.filter((load) => {
    const originMatch = load.origin_city && load.origin_state &&
      containsWords(text, load.origin_city) &&
      textMentionsState(text, load.origin_state);
    const destMatch = load.dest_city && load.dest_state &&
      containsWords(text, load.dest_city) &&
      textMentionsState(text, load.dest_state);
    return originMatch && destMatch;
  });
}

function findCityMatches(text, loads) {
  return loads.filter((load) =>
    (load.origin_city && containsWords(text, load.origin_city)) ||
    (load.dest_city && containsWords(text, load.dest_city))
  );
}

function findStateMatches(text, loads) {
  return loads.filter((load) =>
    textMentionsState(text, load.origin_state) || textMentionsState(text, load.dest_state)
  );
}

function extractDate(text) {
  const match = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (!match) return null;
  const month = parseInt(match[1], 10);
  const day = parseInt(match[2], 10);
  const year = match[3] ? (match[3].length === 2 ? 2000 + parseInt(match[3], 10) : parseInt(match[3], 10)) : null;
  return { month, day, year };
}

function matchesExtractedDate(loadDate, extracted) {
  const d = new Date(loadDate);
  if (extracted.year !== null && d.getFullYear() !== extracted.year) return false;
  return d.getMonth() + 1 === extracted.month && d.getDate() === extracted.day;
}

// Several loads fit: a date in the email decides first, then the next
// pickup still ahead (a pickup already past is a worse guess), then the
// earliest pickup of all.
function resolveTie(candidates, text, now = new Date()) {
  const extracted = extractDate(text);
  let pool = candidates;
  if (extracted) {
    const dateFiltered = candidates.filter((load) => load.early_pu && matchesExtractedDate(load.early_pu, extracted));
    if (dateFiltered.length >= 1) {
      pool = dateFiltered;
    }
  }
  if (pool.length === 1) return pool[0];
  const withPickup = pool.filter((load) => load.early_pu);
  if (withPickup.length === 0) return pool[0];
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const ahead = withPickup.filter((load) => new Date(load.early_pu).getTime() >= startOfToday);
  const choices = ahead.length ? ahead : withPickup;
  return choices.reduce((earliest, load) => (new Date(load.early_pu) < new Date(earliest.early_pu) ? load : earliest));
}

function matchInquiry(emailText, loads) {
  if (!loads || loads.length === 0) {
    return { matchedLoad: null, tier: 'none', refMismatch: false };
  }

  const loadNumberMatch = findLoadNumberMatch(emailText, loads);
  if (loadNumberMatch) {
    return { matchedLoad: loadNumberMatch, tier: 'load_number', refMismatch: false };
  }

  // A carrier who cites an explicit reference/order/PRO number is asking
  // about one specific load. If that number doesn't resolve to anything we
  // have, a location-based fallback match below could easily be a
  // different, coincidentally-similar load -- so it's still surfaced (the
  // fail-safe: something for a human to look at beats nothing), but flagged
  // as `refMismatch` so the UI can call it out distinctly rather than
  // presenting it with the same confidence as an unflagged match.
  const refMismatch = mentionsExplicitReferenceNumber(emailText);

  const cityStateMatches = findCityStateMatches(emailText, loads);
  if (cityStateMatches.length > 0) {
    return { matchedLoad: resolveTie(cityStateMatches, emailText), tier: 'city_state', refMismatch };
  }

  const cityMatches = findCityMatches(emailText, loads);
  if (cityMatches.length > 0) {
    return { matchedLoad: resolveTie(cityMatches, emailText), tier: 'city', refMismatch };
  }

  const stateMatches = findStateMatches(emailText, loads);
  if (stateMatches.length > 0) {
    return { matchedLoad: resolveTie(stateMatches, emailText), tier: 'state', refMismatch };
  }

  return { matchedLoad: null, tier: 'none', refMismatch: false };
}

module.exports = {
  matchInquiry,
  extractDate,
  findLoadNumberMatch,
  mentionsExplicitReferenceNumber,
  findCityStateMatches,
  findCityMatches,
  findStateMatches,
  resolveTie,
  containsWords,
};
