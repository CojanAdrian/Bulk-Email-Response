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

  test('says when an email is not an inquiry, and then names no load', async () => {
    global.fetch = jest.fn(() => reply(200, answerBody('{"kind": "marketing", "load_id": 7}')));
    const read = await ai.readInquiry({ subject: 'Introducing Railway Websites', body: 'host static sites', from: 'news@railway.com' }, [{ id: 7 }]);
    expect(read).toMatchObject({ kind: 'marketing', load_id: null });
  });

  test('load notes go to AI for matching', async () => {
    global.fetch = jest.fn(() => reply(200, answerBody('{"kind": "inquiry", "load_id": 7}')));
    const read = await ai.readInquiry({ subject: 's', body: 'b', from: 'f' }, [{ id: 7, load_number: 'L7', comment: '1p1d / $38 LUMP AT DEL' }]);
    expect(read).toMatchObject({ kind: 'inquiry', load_id: 7 });
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).contents[0].parts[0].text).toContain('notes: 1p1d / $38 LUMP AT DEL');
  });

  test('an instruction in the comment is copied word for word', async () => {
    global.fetch = jest.fn(() => reply(200, answerBody('{"keep": [1], "tags": null}')));
    const text = await ai.draftReply({}, 'PU: Chicago, IL', { comment: '1P1D - PICKUP LOADED DELIVER AND BRING EMPTY' });
    expect(text).toBe('PU: Chicago, IL\n1P1D - PICKUP LOADED DELIVER AND BRING EMPTY');
  });

  test('tags become one sentence and broker-only parts never reach the carrier', async () => {
    global.fetch = jest.fn(() => reply(200, answerBody('{"keep": [], "tags": "Requires a food grade trailer and PPE."}')));
    const text = await ai.draftReply({}, 'PU: East Brunswick, NJ', { comment: 'PPE/ FOOD GRADE / MUST CHECK IN WITH TPF#/ -250 PENALTY / LATE FEE AT PU' });
    expect(text).toBe('PU: East Brunswick, NJ\nRequires a food grade trailer and PPE.');
    const prompt = JSON.parse(global.fetch.mock.calls[0][1].body).contents[0].parts[0].text;
    expect(prompt).not.toMatch(/PENALTY|LATE FEE|TPF/);
  });

  test('AI cannot slip a broker-only part in by number', async () => {
    global.fetch = jest.fn(() => reply(200, answerBody('{"keep": [1, 2, 3], "tags": null}')));
    const text = await ai.draftReply({}, 'PU: X', { comment: 'DRIVER MUST BRING LOAD BARS / NO PENALTY HERE / -250 PENALTY' });
    expect(text).toBe('PU: X\nDRIVER MUST BRING LOAD BARS');
  });

  test('a load with no comment gets no AI draft and no AI call', async () => {
    global.fetch = jest.fn();
    expect(await ai.draftReply({}, 'PU: Bartlett, IL', { comment: null })).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
