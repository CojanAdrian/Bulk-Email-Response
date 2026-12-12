import { get, post, patch, del } from './client';

export function listLoads(status) {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return get(`/api/loads${query}`);
}

export function getLoad(id) {
  return get(`/api/loads/${id}`);
}

export function previewLoadReply(id) {
  return get(`/api/loads/${id}/preview-reply`);
}

export function lookupLoadByNumber(loadNumber) {
  return get(`/api/loads/lookup?load_number=${encodeURIComponent(loadNumber)}`);
}

export function updateLoad(id, data) {
  return patch(`/api/loads/${id}`, data);
}

export function deleteLoad(id) {
  return del(`/api/loads/${id}`);
}

export function bulkDeleteLoads(ids) {
  return post('/api/loads/bulk-delete', { ids });
}

export function bulkUpdateLoadStatus(ids, status) {
  return post('/api/loads/bulk-status', { ids, status });
}

export function uploadLoads(loads) {
  return post('/api/loads/upload', { loads }, { timeoutMs: 60000 });
}

export function createLoad(data) {
  return post('/api/loads', data);
}

export function bulkSetIncludeRate(ids, includeRate) {
  return post('/api/loads/bulk-include-rate', { ids, includeRate });
}

export function getLoadsStats({ from, to, sort, direction } = {}) {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (sort) params.set('sort', sort);
  if (direction) params.set('direction', direction);
  const query = params.toString();
  return get(`/api/loads/stats${query ? `?${query}` : ''}`);
}

// Rate memory, history timeline and who asked about one load.
export function getLoadInsights(id) {
  return get(`/api/loads/${id}/insights`);
}

// Puts deleted loads (and their carrier history) back: the "undo" a delete returned.
export function restoreLoads(undo) {
  return post('/api/loads/restore', { undo }, { timeoutMs: 30000 });
}

// Rate in replies off (or on) for every active load at once.
export function setAllRates(includeRate) {
  return post('/api/loads/bulk-include-rate', { ids: 'all', includeRate });
}
