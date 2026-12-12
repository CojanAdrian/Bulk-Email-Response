require('dotenv').config();
const request = require('supertest');
const bcrypt = require('bcrypt');
const { createApp } = require('../src/app');
const { createTestPool, resetTables } = require('./setupTestDb');

// Undo, history, rate memory, owner updates and the extra McLeod columns.
describe('loads: undo, history, rate memory', () => {
  let pool;
  let app;
  let agent;
  let userId;
  let wsHub;

  beforeAll(() => {
    pool = createTestPool();
  });

  afterAll(async () => {
    await pool.end();
  });

  beforeEach(async () => {
    await resetTables(pool);
    await pool.query('DELETE FROM carrier_lane_history');
    await pool.query('DELETE FROM carriers');
    wsHub = { emitToUser: jest.fn() };
    app = createApp(pool, wsHub);
    const passwordHash = await bcrypt.hash('correcthorse', 10);
    const [result] = await pool.query("INSERT INTO users (username, password_hash, role) VALUES ('testuser', ?, 'user')", [passwordHash]);
    userId = result.insertId;
    agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'testuser', password: 'correcthorse' });
  });

  async function addLoad(fields = {}) {
    const row = { load_number: 'L1', origin_city: 'Dallas', origin_state: 'TX', dest_city: 'Atlanta', dest_state: 'GA', user_id: userId, ...fields };
    const keys = Object.keys(row);
    const [r] = await pool.query(`INSERT INTO loads (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map((k) => row[k]));
    return r.insertId;
  }

  test('a deleted load and its carrier history come back with Undo', async () => {
    const id = await addLoad({ target_pay: 2400, early_pu: '2026-12-14 08:00:00', status: 'booked' });
    const [c] = await pool.query("INSERT INTO carriers (user_id, company_name) VALUES (?, 'Redline')", [userId]);
    await pool.query("INSERT INTO carrier_lane_history (carrier_id, user_id, load_id, origin_city, origin_state, dest_city, dest_state, rate) VALUES (?, ?, ?, 'Dallas', 'TX', 'Atlanta', 'GA', 2100)", [c.insertId, userId, id]);

    const del = await agent.delete(`/api/loads/${id}`);
    expect(del.status).toBe(200);
    const [[gone]] = await pool.query('SELECT COUNT(*) AS n FROM loads WHERE id = ?', [id]);
    expect(gone.n).toBe(0);

    const back = await agent.post('/api/loads/restore').send({ undo: del.body.undo });
    expect(back.body).toEqual({ restored: 1 });
    const [[load]] = await pool.query("SELECT target_pay, status, DATE_FORMAT(early_pu, '%Y-%m-%d %H:%i') AS pu FROM loads WHERE id = ?", [id]);
    expect(load).toEqual({ target_pay: '2400.00', status: 'booked', pu: '2026-12-14 08:00' });
    const [history] = await pool.query('SELECT rate FROM carrier_lane_history WHERE load_id = ?', [id]);
    expect(history).toHaveLength(1);
  });

  test('Undo never restores another user\'s load', async () => {
    const res = await agent.post('/api/loads/restore').send({ undo: { loads: [{ id: 999999, load_number: 'X', user_id: userId + 1000 }], history: [] } });
    expect(res.body).toEqual({ restored: 0 });
  });

  test('every change lands in the load\'s history', async () => {
    const id = await addLoad();
    await agent.patch(`/api/loads/${id}`).send({ target_pay: 2500 });
    await agent.patch(`/api/loads/${id}`).send({ status: 'booked' });
    const res = await agent.get(`/api/loads/${id}/insights`);
    expect(res.body.events.map((e) => e.kind)).toEqual(['status:booked', 'edited']);
    expect(res.body.events[1].detail).toBe('target pay');
  });

  test('rate memory shows what was paid on the same lane before', async () => {
    const id = await addLoad();
    const [c] = await pool.query("INSERT INTO carriers (user_id, company_name) VALUES (?, 'Redline')", [userId]);
    for (const [rate, day] of [[2100, '2026-11-01'], [2600, '2026-11-20'], [1900, '2026-10-01']]) {
      await pool.query("INSERT INTO carrier_lane_history (carrier_id, user_id, origin_city, origin_state, dest_city, dest_state, rate, ran_at) VALUES (?, ?, 'Dallas', 'TX', 'Atlanta', 'GA', ?, ?)", [c.insertId, userId, rate, day]);
    }
    const res = await agent.get(`/api/loads/${id}/insights`);
    expect(res.body.rateMemory).toMatchObject({ scope: 'lane', runs: 3, last: 2600, high: 2600, low: 1900, lastDay: '2026-11-20', lastCarrier: 'Redline' });
  });

  test('when an admin edits someone\'s load, the owner\'s screen updates', async () => {
    const id = await addLoad();
    const passwordHash = await bcrypt.hash('adminpw', 10);
    const [admin] = await pool.query("INSERT INTO users (username, password_hash, role) VALUES ('boss', ?, 'admin')", [passwordHash]);
    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/login').send({ username: 'boss', password: 'adminpw' });
    wsHub.emitToUser.mockClear();
    await adminAgent.patch(`/api/loads/${id}`).send({ comment: 'call first' });
    const targets = wsHub.emitToUser.mock.calls.map((call) => call[0]);
    expect(targets).toEqual(expect.arrayContaining([userId, admin.insertId]));
  });

  test('Hide all rates covers every active load', async () => {
    await addLoad({ load_number: 'A' });
    await addLoad({ load_number: 'B' });
    await addLoad({ load_number: 'C', status: 'booked' });
    const res = await agent.post('/api/loads/bulk-include-rate').send({ ids: 'all', includeRate: false });
    expect(res.body.updated).toBe(2);
    const [rows] = await pool.query('SELECT load_number, include_rate FROM loads ORDER BY load_number');
    expect(rows.map((r) => r.include_rate)).toEqual([0, 0, 1]);
  });

  test('the import keeps max pay, what the customer pays, distance and salesperson', async () => {
    const res = await agent.post('/api/loads/upload').send({
      loads: [{ load_number: 'M1', origin_city: 'DALLAS', origin_state: 'tx', max_pay: '2,800', total_charge: 3400, distance: '812', salesperson: ' Ana ' }],
    });
    expect(res.body).toEqual({ inserted: 1, updated: 0 });
    const [[row]] = await pool.query("SELECT max_pay, total_charge, distance, salesperson FROM loads WHERE load_number = 'M1'");
    expect(row).toEqual({ max_pay: '2800.00', total_charge: '3400.00', distance: 812, salesperson: 'Ana' });
  });

  test('bulk status says what each load was, for Undo', async () => {
    const a = await addLoad({ load_number: 'A' });
    const b = await addLoad({ load_number: 'B', status: 'covered' });
    const res = await agent.post('/api/loads/bulk-status').send({ ids: [a, b], status: 'booked' });
    expect(res.body.before).toEqual(expect.arrayContaining([{ id: a, status: 'active' }, { id: b, status: 'covered' }]));
  });
});
