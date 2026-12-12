import { useEffect, useState } from 'react';
import { getGmailStatus } from '../api/gmail';
import { subscribe } from './liveSocket';

// Lightweight, independent of GmailConnectionPanel's own fetch -- used
// anywhere a quick "is an account connected yet?" signal is needed (e.g. a
// sidebar nudge badge) without depending on that panel being mounted.
export function useGmailConnected() {
  const [connected, setConnected] = useState(null); // null = not known yet

  useEffect(() => {
    let ignore = false;
    getGmailStatus()
      .then((data) => {
        if (!ignore) setConnected(Boolean(data.connected));
      })
      .catch(() => {
        if (!ignore) setConnected(null);
      });
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    return subscribe('gmail:status', (payload) => {
      setConnected(Boolean(payload.connected));
    });
  }, []);

  return connected;
}

const STALE_MS = 5 * 60 * 1000;

// True when the inbox check has been failing for over five minutes: new
// carrier emails are not arriving, and the person should know.
export function useGmailFailing() {
  const [health, setHealth] = useState({ okAt: null, error: null });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let ignore = false;
    Promise.resolve()
      .then(() => getGmailStatus())
      .then((data) => {
        if (!ignore && data) setHealth({ okAt: data.pollOkAt || null, error: data.pollError || null });
      })
      .catch(() => {});
    const off = subscribe('gmail:health', (payload) => setHealth({ okAt: payload?.okAt || null, error: payload?.error || null }));
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => {
      ignore = true;
      off();
      clearInterval(timer);
    };
  }, []);

  if (!health.error) return false;
  const okAt = health.okAt ? new Date(health.okAt).getTime() : 0;
  return !okAt || now - okAt > STALE_MS;
}
