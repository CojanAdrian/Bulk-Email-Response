require('dotenv').config();
const request = require('supertest');
const bcrypt = require('bcrypt');
const { createApp } = require('../src/app');
const { createTestPool, resetTables } = require('./setupTestDb');

jest.mock('../src/lib/googleOAuth');
const googleOAuth = require('../src/lib/googleOAuth');

describe('gmail routes', () => {
  let pool;
  let app;
  let agent;

  beforeAll(() => {
    pool = createTestPool();
    app = createApp(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    await resetTables(pool);
    const passwordHash = await bcrypt.hash('correcthorse', 10);
    await pool.query("INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'user')", ['testuser', passwordHash]);
    agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'testuser', password: 'correcthorse' });
  });

  test('rejects unauthenticated requests', async () => {
    const res = await request(app).get('/api/gmail/status');
    expect(res.status).toBe(401);
  });

  test('status reports not connected when no email_accounts row exists', async () => {
    const res = await agent.get('/api/gmail/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ connected: false });
  });

  test('connect redirects to the URL from getAuthUrl', async () => {
    googleOAuth.getAuthUrl.mockReturnValue('https://accounts.google.com/o/oauth2/mock-url');
    const res = await agent.get('/api/gmail/connect');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://accounts.google.com/o/oauth2/mock-url');
  });

  test('oauth callback stores the connection and redirects to the frontend', async () => {
    googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
    googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');

    const res = await agent.get('/api/gmail/oauth/callback?code=auth-code-123');
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('gmail=connected');

    const statusRes = await agent.get('/api/gmail/status');
    expect(statusRes.body.connected).toBe(true);
    expect(statusRes.body.gmailAddress).toBe('kenny@igtfreight.com');
    expect(statusRes.body.autoSendEnabled).toBe(false);
  });

  test('oauth callback with no code returns 400', async () => {
    const res = await agent.get('/api/gmail/oauth/callback');
    expect(res.status).toBe(400);
  });

  test('re-connecting updates the stored account rather than creating a second row', async () => {
    googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
    googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
    await agent.get('/api/gmail/oauth/callback?code=first-code');

    googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-2', refresh_token: 'refresh-2' });
    googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
    await agent.get('/api/gmail/oauth/callback?code=second-code');

    const [rows] = await pool.query(
      'SELECT * FROM email_accounts WHERE user_id = (SELECT id FROM users WHERE username = ?)',
      ['testuser']
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].refresh_token).toBe('refresh-2');
  });

  test('disconnect removes the stored account', async () => {
    googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
    googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
    await agent.get('/api/gmail/oauth/callback?code=auth-code-123');

    const res = await agent.post('/api/gmail/disconnect');
    expect(res.status).toBe(200);

    const statusRes = await agent.get('/api/gmail/status');
    expect(statusRes.body.connected).toBe(false);
  });

  describe('PATCH /auto-send', () => {
    test('rejects unauthenticated requests', async () => {
      const res = await request(app).patch('/api/gmail/auto-send').send({ enabled: true });
      expect(res.status).toBe(401);
    });

    test('returns 404 when no Gmail account is connected', async () => {
      const res = await agent.patch('/api/gmail/auto-send').send({ enabled: true });
      expect(res.status).toBe(404);
    });

    test('enables auto-send for the connected account', async () => {
      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
      await agent.get('/api/gmail/oauth/callback?code=auth-code-123');

      const res = await agent.patch('/api/gmail/auto-send').send({ enabled: true });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        connected: true,
        gmailAddress: 'kenny@igtfreight.com',
        connectedAt: expect.any(String),
        autoSendEnabled: true,
        signature: '',
        pollOkAt: null,
        pollError: null,
        pollErrorAt: null,
      });

      const statusRes = await agent.get('/api/gmail/status');
      expect(statusRes.body.autoSendEnabled).toBe(true);
    });

    test('disables auto-send again', async () => {
      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
      await agent.get('/api/gmail/oauth/callback?code=auth-code-123');
      await agent.patch('/api/gmail/auto-send').send({ enabled: true });

      const res = await agent.patch('/api/gmail/auto-send').send({ enabled: false });
      expect(res.status).toBe(200);
      expect(res.body.autoSendEnabled).toBe(false);
    });

    test('only affects the caller\'s own account, not another user\'s', async () => {
      const passwordHash = await bcrypt.hash('otherpw', 10);
      await pool.query("INSERT INTO users (username, password_hash, role) VALUES ('otheruser', ?, 'user')", [passwordHash]);
      const otherAgent = request.agent(app);
      await otherAgent.post('/api/auth/login').send({ username: 'otheruser', password: 'otherpw' });

      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
      await agent.get('/api/gmail/oauth/callback?code=auth-code-123');
      googleOAuth.getUserEmailAddress.mockResolvedValue('other@example.com');
      await otherAgent.get('/api/gmail/oauth/callback?code=other-code');

      await agent.patch('/api/gmail/auto-send').send({ enabled: true });

      const otherStatus = await otherAgent.get('/api/gmail/status');
      expect(otherStatus.body.autoSendEnabled).toBe(false);
    });
  });

  describe('PATCH /signature', () => {
    test('rejects unauthenticated requests', async () => {
      const res = await request(app).patch('/api/gmail/signature').send({ signature: 'John Doe' });
      expect(res.status).toBe(401);
    });

    test('returns 404 when no Gmail account is connected', async () => {
      const res = await agent.patch('/api/gmail/signature').send({ signature: 'John Doe' });
      expect(res.status).toBe(404);
    });

    test('sets the signature for the connected account', async () => {
      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
      await agent.get('/api/gmail/oauth/callback?code=auth-code-123');

      const res = await agent.patch('/api/gmail/signature').send({ signature: 'John Doe\nABC Logistics' });
      expect(res.status).toBe(200);
      expect(res.body.signature).toBe('John Doe\nABC Logistics');

      const statusRes = await agent.get('/api/gmail/status');
      expect(statusRes.body.signature).toBe('John Doe\nABC Logistics');
    });

    test('clears the signature when set to an empty string', async () => {
      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
      await agent.get('/api/gmail/oauth/callback?code=auth-code-123');
      await agent.patch('/api/gmail/signature').send({ signature: 'John Doe' });

      const res = await agent.patch('/api/gmail/signature').send({ signature: '' });
      expect(res.status).toBe(200);
      expect(res.body.signature).toBe('');
    });

    test('only affects the caller\'s own account, not another user\'s', async () => {
      const passwordHash = await bcrypt.hash('otherpw', 10);
      await pool.query("INSERT INTO users (username, password_hash, role) VALUES ('otheruser', ?, 'user')", [passwordHash]);
      const otherAgent = request.agent(app);
      await otherAgent.post('/api/auth/login').send({ username: 'otheruser', password: 'otherpw' });

      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
      await agent.get('/api/gmail/oauth/callback?code=auth-code-123');
      googleOAuth.getUserEmailAddress.mockResolvedValue('other@example.com');
      await otherAgent.get('/api/gmail/oauth/callback?code=other-code');

      await agent.patch('/api/gmail/signature').send({ signature: 'John Doe' });

      const otherStatus = await otherAgent.get('/api/gmail/status');
      expect(otherStatus.body.signature).toBe('');
    });
  });

  describe('wsHub emits', () => {
    let hubApp;
    let hubAgent;
    let wsHub;

    beforeEach(async () => {
      wsHub = { emitToUser: jest.fn() };
      hubApp = createApp(pool, wsHub);
      hubAgent = request.agent(hubApp);
      await hubAgent.post('/api/auth/login').send({ username: 'testuser', password: 'correcthorse' });
    });

    test('oauth callback emits gmail:status with the connected shape', async () => {
      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');

      await hubAgent.get('/api/gmail/oauth/callback?code=auth-code-123');

      expect(wsHub.emitToUser).toHaveBeenCalledTimes(1);
      const [userIdArg, event, payload] = wsHub.emitToUser.mock.calls[0];
      expect(event).toBe('gmail:status');
      expect(payload.connected).toBe(true);
      expect(payload.gmailAddress).toBe('kenny@igtfreight.com');
      expect(typeof userIdArg).toBe('number');
    });

    test('disconnect emits gmail:status with connected: false', async () => {
      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
      await hubAgent.get('/api/gmail/oauth/callback?code=auth-code-123');
      wsHub.emitToUser.mockClear();

      await hubAgent.post('/api/gmail/disconnect');

      const [, event, payload] = wsHub.emitToUser.mock.calls[0];
      expect(event).toBe('gmail:status');
      expect(payload).toEqual({ connected: false });
    });

    test('PATCH /auto-send emits gmail:status with the updated autoSendEnabled value', async () => {
      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
      await hubAgent.get('/api/gmail/oauth/callback?code=auth-code-123');
      wsHub.emitToUser.mockClear();

      await hubAgent.patch('/api/gmail/auto-send').send({ enabled: true });

      const [, event, payload] = wsHub.emitToUser.mock.calls[0];
      expect(event).toBe('gmail:status');
      expect(payload.autoSendEnabled).toBe(true);
    });

    test('PATCH /signature emits gmail:status with the updated signature', async () => {
      googleOAuth.exchangeCodeForTokens.mockResolvedValue({ access_token: 'access-1', refresh_token: 'refresh-1' });
      googleOAuth.getUserEmailAddress.mockResolvedValue('kenny@igtfreight.com');
      await hubAgent.get('/api/gmail/oauth/callback?code=auth-code-123');
      wsHub.emitToUser.mockClear();

      await hubAgent.patch('/api/gmail/signature').send({ signature: 'John Doe' });

      const [, event, payload] = wsHub.emitToUser.mock.calls[0];
      expect(event).toBe('gmail:status');
      expect(payload.signature).toBe('John Doe');
    });
  });
});
