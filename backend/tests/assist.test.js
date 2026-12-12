require('dotenv').config();
jest.mock('../src/lib/ai');
const request = require('supertest');
const bcrypt = require('bcrypt');
const ai = require('../src/lib/ai');
const { createApp } = require('../src/app');
const { mondayOf } = require('../src/routes/assist');
const { createTestPool, resetTables } = require('./setupTestDb');

describe('assist: AI, follow-ups, saved views, weekly report', () => {
  let pool;
  let app;
  let agent;
  let userId;
  let accountId;

  beforeAll(() => {
    pool = createTestPool();
    app = createApp(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    await resetTables(pool);
    await pool.query('DELETE FROM carrier_lane_history');
    await pool.query('DELETE FROM carriers');
    await pool.query('DELETE FROM user_settings');
    const passwordHash = await bcrypt.hash('correcthorse', 10);
    const [u] = await pool.query("INSERT INTO users (username, password_hash, role) VALUES ('testuser', ?, 'user')", [passwordHash]);
    userId = u.insertId;
    const [a] = await pool.query("INSERT INTO email_accounts (user_id, gmail_address, refresh_token) VALUES (?, 'me@brokerage.test', 'r')", [userId]);
    accountId = a.insertId;
    agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'testuser', password: 'correcthorse' });
  });

  test('mondayOf finds the Monday of any day', () => {
    expect(mondayOf('2026-12-13')).toBe('2026-12-07'); // a Sunday
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
  });

  describe('AI', () => {
    test('says clearly when AI is not set up', async () => {
      ai.configured.mockReturnValue(false);
      const res = await agent.post('/api/assist/ask').send({ question: 'how many loads?' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/GEMINI_API_KEY/);
    });

    test('respects AI turned off in Settings', async () => {
      ai.configured.mockReturnValue(true);
      await agent.patch('/api/settings').send({ ai: { enabled: false } });
      const res = await agent.post('/api/assist/ask').send({ question: 'how many loads?' });
      expect(res.status).toBe(400);
      expect(ai.answer).not.toHaveBeenCalled();
    });

    test('reads an inquiry and keeps the draft beside it', async () => {
      ai.configured.mockReturnValue(true);
      const [l] = await pool.query("INSERT INTO loads (load_number, origin_city, origin_state, dest_city, dest_state, user_id, target_pay, include_rate, early_pu) VALUES ('4521', 'Dallas', 'TX', 'Atlanta', 'GA', ?, 2400, 1, '2026-12-14 08:00:00')", [userId]);
      const [i] = await pool.query(
        "INSERT INTO email_inquiries (user_id, email_account_id, gmail_message_id, from_address, subject, body_snippet, received_at, reply_status) VALUES (?, ?, 'm1', 'c@x.com', 'the Dallas load', 'can you do 2600? MC 123456', NOW(), 'pending_review')",
        [userId, accountId]
      );
      ai.readInquiry.mockResolvedValue({ load_id: l.insertId, mc: '123456', offer: 2600, truck: '53 van', empty_at: 'Dallas today', question: 'can you do 2600?', model: 'gemini-test' });
      ai.draftReply.mockResolvedValue('Hi, best I can do is 2400.');
      const res = await agent.post(`/api/assist/inquiries/${i.insertId}/read`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ ai_load_id: l.insertId, ai_mc: '123456', ai_draft: 'Hi, best I can do is 2400.' });
      // The match itself is untouched: AI only suggests.
      const [[row]] = await pool.query('SELECT matched_load_id FROM email_inquiries WHERE id = ?', [i.insertId]);
      expect(row.matched_load_id).toBeNull();
    });

    test('answers a question from the user\'s own data', async () => {
      ai.configured.mockReturnValue(true);
      ai.answer.mockResolvedValue('Two loads.');
      const res = await agent.post('/api/assist/ask').send({ question: 'how many loads?' });
      expect(res.body).toEqual({ answer: 'Two loads.' });
      expect(ai.answer.mock.calls[0][0]).toBe('how many loads?');
    });
  });

  test('follow-ups: add, list, snooze, done', async () => {
    const add = await agent.post('/api/assist/follow-ups').send({ note: 'Call Redline', due_at: '2026-12-13T15:00:00.000Z' });
    expect(add.status).toBe(201);
    let list = await agent.get('/api/assist/follow-ups');
    expect(list.body).toEqual([expect.objectContaining({ note: 'Call Redline', due_at: '2026-12-13T15:00:00.000Z' })]);
    expect((await agent.post(`/api/assist/follow-ups/${add.body.id}/snooze`).send({ minutes: 30 })).status).toBe(200);
    expect((await agent.post(`/api/assist/follow-ups/${add.body.id}/done`)).status).toBe(200);
    list = await agent.get('/api/assist/follow-ups');
    expect(list.body).toEqual([]);
  });

  test('saved views keep only known filters', async () => {
    const res = await agent.post('/api/assist/views').send({ name: 'CA reefer', view: { status: 'active', equipment: 'R', origin: 'CA', evil: 'x' } });
    expect(res.body.view).toEqual({ status: 'active', equipment: 'R', origin: 'CA' });
    const list = await agent.get('/api/assist/views');
    expect(list.body).toEqual([{ id: res.body.id, name: 'CA reefer', view: { status: 'active', equipment: 'R', origin: 'CA' } }]);
  });

  test('the weekly report adds up booked loads and GP', async () => {
    const [c] = await pool.query("INSERT INTO carriers (user_id, company_name) VALUES (?, 'Redline')", [userId]);
    for (const [num, gp] of [['A', 300], ['B', 500]]) {
      const [l] = await pool.query("INSERT INTO loads (load_number, origin_city, origin_state, dest_city, dest_state, user_id, status, booked_at) VALUES (?, 'Dallas', 'TX', 'Atlanta', 'GA', ?, 'booked', '2026-12-08 10:00:00')", [num, userId]);
      await pool.query("INSERT INTO carrier_lane_history (carrier_id, user_id, load_id, origin_city, origin_state, dest_city, dest_state, rate, gp) VALUES (?, ?, ?, 'Dallas', 'TX', 'Atlanta', 'GA', 2000, ?)", [c.insertId, userId, l.insertId, gp]);
    }
    const res = await agent.get('/api/assist/week?start=2026-12-10');
    expect(res.body).toMatchObject({ start: '2026-12-07', booked: 2, gp: 800, avgGp: 400 });
    expect(res.body.carriers[0]).toEqual({ name: 'Redline', loads: 2, gp: 800 });
    expect(res.body.days[1]).toEqual({ day: '2026-12-08', booked: 2, gp: 800 });
  });
});
