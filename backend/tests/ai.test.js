const ai = require('../src/lib/ai');

function reply(status, body) {
  return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body), text: () => Promise.resolve(JSON.stringify(body)) });
}
const answerBody = (text, finishReason = 'STOP') => ({ candidates: [{ content: { parts: [{ text }] }, finishReason }] });

describe('Gemini calls', () => {
  const realFetch = global.fetch;
  let errorSpy;
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-key';
    delete process.env.GEMINI_MODEL;
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    global.fetch = realFetch;
    errorSpy.mockRestore();
    delete process.env.GEMINI_API_KEY;
  });

  test('2.5 Flash is asked not to think, so the answer is not used up', async () => {
    global.fetch = jest.fn(() => reply(200, answerBody('Dallas to Miami, 1,310 mi')));
    expect(await ai.answer('longest?', { loads: [] })).toBe('Dallas to Miami, 1,310 mi');
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
  });

  test('an empty answer says so instead of a bare failure', async () => {
    global.fetch = jest.fn(() => reply(200, { candidates: [{ content: { parts: [] }, finishReason: 'MAX_TOKENS' }] }));
    expect(await ai.answer('q', {})).toBeNull();
    expect(ai.problem()).toMatch(/empty answer/i);
  });

  test('a retired model falls back to the current Flash', async () => {
    global.fetch = jest.fn().mockReturnValueOnce(reply(404, { error: 'not found' })).mockReturnValueOnce(reply(200, answerBody('ok')));
    expect(await ai.answer('q', {})).toBe('ok');
    expect(global.fetch.mock.calls[1][0]).toContain('gemini-flash-latest');
  });

  test('a used-up free limit and a bad key are named', async () => {
    global.fetch = jest.fn(() => reply(429, {}));
    await ai.answer('q', {});
    expect(ai.problem()).toMatch(/free Gemini limit/i);
    global.fetch = jest.fn(() => reply(403, {}));
    await ai.answer('q', {});
    expect(ai.problem()).toMatch(/API key/i);
  });

  test('JSON wrapped in a code fence is still read', async () => {
    global.fetch = jest.fn(() => reply(200, answerBody('```json\n{"load_id": 7, "mc": "MC 123456", "offer": 2100}\n```')));
    const read = await ai.readInquiry({ subject: 's', body: 'b', from: 'f' }, [{ id: 7 }]);
    expect(read).toMatchObject({ load_id: 7, mc: '123456', offer: 2100 });
  });
});
