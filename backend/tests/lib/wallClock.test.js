const { wallClockReplacer } = require('../../src/lib/wallClock');

test('pickup times go out as wall-clock text without a zone', () => {
  const row = { early_pu: new Date(2026, 11, 13, 8, 0, 0), matched_load_late_del: new Date(2026, 11, 14, 17, 30, 0), received_at: new Date(Date.UTC(2026, 11, 13, 14, 0, 0)) };
  const out = JSON.parse(JSON.stringify(row, wallClockReplacer));
  expect(out.early_pu).toBe('2026-12-13T08:00:00');
  expect(out.matched_load_late_del).toBe('2026-12-14T17:30:00');
  expect(out.received_at).toBe('2026-12-13T14:00:00.000Z');
});
