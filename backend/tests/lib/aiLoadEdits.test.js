const { preview, cleanFields } = require('../../src/lib/aiLoadEdits');

const LOADS = [
  { id: 1, load_number: 'A1', origin_city: 'Dallas', origin_state: 'TX', dest_city: 'Miami', dest_state: 'FL', customer: 'FedEx', target_pay: null, include_rate: 1, status: 'active' },
  { id: 2, load_number: 'A2', origin_city: 'Dallas', origin_state: 'TX', dest_city: 'Miami', dest_state: 'FL', customer: 'FedEx', target_pay: 2100, include_rate: 1, status: 'active' },
];

test('a plan keeps only your loads, allowed fields and real changes', () => {
  const plan = { summary: 's', groups: [{ load_ids: [1, 2, 99], set: { include_rate: false, user_id: 7, target_pay: null } }], delete_ids: [2, 42] };
  const out = preview(plan, LOADS);
  expect(out.changes.map((c) => c.id)).toEqual([1, 2]);
  expect(out.changes[0].fields).toEqual({ include_rate: { label: 'Rate in replies', from: true, to: false } });
  expect(out.changes[1].fields.target_pay).toEqual({ label: 'Target rate', from: 2100, to: null });
  expect(out.deletes.map((d) => d.id)).toEqual([2]);
});

test('values of the wrong shape are dropped', () => {
  expect(cleanFields({ target_pay: 'abc', status: 'gone', early_pu: '2026-12-20 08:00', origin_state: 'Texas' })).toEqual({ early_pu: '2026-12-20 08:00:00' });
});
