// Pickup and delivery times are wall-clock times ("8:00 at the dock"), saved
// without a timezone. mysql2 reads them as the server's local time, and a
// plain JSON Date adds a "Z", so on a UTC server a browser in Chicago showed
// 8:00 as 2:00. These columns go out as local text without a zone instead,
// which every browser reads as that same wall-clock time.
const WALL_CLOCK = new Set(['early_pu', 'late_pu', 'early_del', 'late_del']);

const pad = (n) => String(n).padStart(2, '0');

function wallClockText(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function isWallClockKey(key) {
  return WALL_CLOCK.has(key) || (key.startsWith('matched_load_') && WALL_CLOCK.has(key.slice('matched_load_'.length)));
}

// A JSON.stringify replacer: `this[key]` is still the Date before toJSON ran.
function wallClockReplacer(key, value) {
  if (key && isWallClockKey(key)) {
    const original = this[key];
    if (original instanceof Date && !Number.isNaN(original.getTime())) return wallClockText(original);
  }
  return value;
}

module.exports = { wallClockReplacer, wallClockText };
