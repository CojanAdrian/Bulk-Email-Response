import { get } from './client';

// Loads booked today, average gross profit per day for the last week, and
// today's reply times.
export function getToday() {
  // Your UTC offset in minutes, so "today" is your day, not the server's.
  return get(`/api/stats/today?offset=${-new Date().getTimezoneOffset()}`);
}
