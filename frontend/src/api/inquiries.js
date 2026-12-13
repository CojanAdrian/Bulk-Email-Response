import { get, post, patch } from './client';

export function listInquiries(replyStatus, { order, limit } = {}) {
  const params = new URLSearchParams();
  if (replyStatus) params.set('reply_status', replyStatus);
  if (order) params.set('order', order);
  if (limit) params.set('limit', String(limit));
  const query = params.toString();
  return get(`/api/inquiries${query ? `?${query}` : ''}`);
}

export function sendInquiryReply(id, body) {
  return post(`/api/inquiries/${id}/send`, body ? { body } : {});
}

export function rejectInquiry(id) {
  return post(`/api/inquiries/${id}/reject`, {});
}

export function bulkSendInquiries(items) {
  // Each reply takes a few seconds to go out through Gmail.
  return post('/api/inquiries/bulk-send', { items }, { timeoutMs: 20000 + items.length * 8000 });
}

export function bulkRejectInquiries(ids) {
  return post('/api/inquiries/bulk-reject', { ids });
}

// Re-assigns an inquiry to a different load than whichever tier picked --
// pass null to detach the match entirely. See ReviewQueue's "Change
// match" control.
export function reassignInquiry(id, loadId) {
  return patch(`/api/inquiries/${id}/match`, { matched_load_id: loadId });
}
