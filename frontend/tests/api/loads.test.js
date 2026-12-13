import { describe, test, expect, vi, beforeEach } from 'vitest';
import { listLoads, getLoad, previewLoadReply, updateLoad, deleteLoad, uploadLoads, bulkDeleteLoads, bulkUpdateLoadStatus, createLoad, bulkSetIncludeRate, lookupLoadByNumber } from '../../src/api/loads';

describe('loads api', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  test('lookupLoadByNumber gets /api/loads/lookup with the load number', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve(null) });
    await lookupLoadByNumber('L1001');
    const [url] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads/lookup?load_number=L1001');
  });

  test('listLoads gets /api/loads with no filter when called with no argument', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve([]) });
    await listLoads();
    const [url] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads');
    expect(url).not.toContain('?status=');
  });

  test('listLoads gets /api/loads?status=... when given a filter', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve([]) });
    await listLoads('active');
    const [url] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads?status=active');
  });

  test('getLoad gets /api/loads/:id', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ id: 1 }) });
    await getLoad(1);
    const [url] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads/1');
  });

  test('previewLoadReply gets /api/loads/:id/preview-reply', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ body: 'PU: DALLAS, TX' }) });
    await previewLoadReply(1);
    const [url] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads/1/preview-reply');
  });

  test('updateLoad patches /api/loads/:id with the given data', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ id: 1 }) });
    await updateLoad(1, { target_pay: 1700 });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads/1');
    expect(options.method).toBe('PATCH');
    expect(JSON.parse(options.body)).toEqual({ target_pay: 1700 });
  });

  test('deleteLoad sends a DELETE to /api/loads/:id', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ ok: true }) });
    await deleteLoad(1);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads/1');
    expect(options.method).toBe('DELETE');
  });

  test('uploadLoads posts /api/loads/upload with a loads array', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ inserted: 1, updated: 0 }) });
    await uploadLoads([{ load_number: 'L1' }]);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads/upload');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ loads: [{ load_number: 'L1' }], more: false });
  });

  test('uploadLoads sends a big file in parts and adds up the counts', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ inserted: 100, updated: 50 }) });
    const loads = Array.from({ length: 400 }, (_, i) => ({ load_number: `L${i}` }));
    const onProgress = vi.fn();
    const result = await uploadLoads(loads, { onProgress });
    expect(global.fetch).toHaveBeenCalledTimes(3);
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).loads).toHaveLength(150);
    expect(JSON.parse(global.fetch.mock.calls[2][1].body)).toMatchObject({ more: false });
    expect(result).toEqual({ inserted: 300, updated: 150 });
    expect(onProgress).toHaveBeenLastCalledWith(400, 400);
  });

  test('bulkDeleteLoads posts /api/loads/bulk-delete with the given ids', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ deleted: 2 }) });
    await bulkDeleteLoads([1, 2]);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads/bulk-delete');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ ids: [1, 2] });
  });

  test('bulkUpdateLoadStatus posts /api/loads/bulk-status with ids and status', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ updated: 2 }) });
    await bulkUpdateLoadStatus([1, 2], 'covered');
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads/bulk-status');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ ids: [1, 2], status: 'covered' });
  });

  test('createLoad posts /api/loads with the given data', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ id: 1, load_number: 'L1' }) });
    await createLoad({ load_number: 'L1' });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ load_number: 'L1' });
  });

  test('bulkSetIncludeRate posts /api/loads/bulk-include-rate with ids and includeRate', async () => {
    global.fetch.mockResolvedValue({ ok: true, json: () => Promise.resolve({ updated: 2 }) });
    await bulkSetIncludeRate([1, 2], false);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain('/api/loads/bulk-include-rate');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ ids: [1, 2], includeRate: false });
  });
});
