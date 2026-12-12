import { get, post, del } from './client';

// AI help (Gemini), follow-ups, saved board views and the weekly report.

export function getAiStatus() {
  return get('/api/assist/status');
}

export function readInquiryWithAi(id) {
  return post(`/api/assist/inquiries/${id}/read`, {}, { timeoutMs: 40000 });
}

export function askAnything(question) {
  return post('/api/assist/ask', { question }, { timeoutMs: 40000 });
}

export function listFollowUps() {
  return get('/api/assist/follow-ups');
}

export function addFollowUp({ note, dueAt, loadId = null, carrierId = null }) {
  return post('/api/assist/follow-ups', { note, due_at: dueAt, load_id: loadId, carrier_id: carrierId });
}

export function finishFollowUp(id) {
  return post(`/api/assist/follow-ups/${id}/done`, {});
}

export function snoozeFollowUp(id, minutes) {
  return post(`/api/assist/follow-ups/${id}/snooze`, { minutes });
}

export function listViews() {
  return get('/api/assist/views');
}

export function saveView(name, view) {
  return post('/api/assist/views', { name, view });
}

export function deleteView(id) {
  return del(`/api/assist/views/${id}`);
}

export function getWeek(start) {
  return get(`/api/assist/week${start ? `?start=${encodeURIComponent(start)}` : ''}`);
}
