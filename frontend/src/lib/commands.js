// Commands a screen can run when asked from Ctrl K: the palette sends
// one, and the screen that knows how to do it listens.
const EVENT = 'bp:command';

export function sendCommand(name) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: name }));
}

export function onCommand(handler) {
  const listener = (event) => handler(event.detail);
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
