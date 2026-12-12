import { useSyncExternalStore } from 'react';
import { laneGeometry, project, roadMiles } from './geo';

// What the map should show. Screens write here; UsMap draws it. Neither
// side knows about the other.
let state = { lanes: [], focusId: null, ripples: [], dimmed: false, insets: { left: 0, right: 0 }, theme: 'nightline', hoverId: null, homeTick: 0 };
// What clicking a lane on the map does (set by the screen showing lanes).
let laneClick = null;
const listeners = new Set();

function set(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export function getState() {
  return state;
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// lanes: [{ id, from: [lng, lat], to: [lng, lat], fromLabel, toLabel, gold }]
// A lane with an end outside the map is left out.
export function setLanes(lanes) {
  const drawable = [];
  for (const lane of lanes || []) {
    const geometry = laneGeometry(lane.from, lane.to);
    if (!geometry) continue;
    drawable.push({ ...lane, geometry, miles: roadMiles(lane.from, lane.to) });
  }
  set({ lanes: drawable });
}

export function setFocus(id) {
  if (state.focusId === id) return;
  set({ focusId: id ?? null });
}

// A wave through the dot field from one place, e.g. where a new inquiry's
// load picks up.
export function ripple(lngLat) {
  const point = project(lngLat);
  if (!point) return;
  const now = Date.now();
  const live = state.ripples.filter((r) => now - r.startedAt < RIPPLE_MS);
  set({ ripples: [...live, { x: point[0], y: point[1], startedAt: now }] });
}

export function setDimmed(dimmed) {
  if (state.dimmed === Boolean(dimmed)) return;
  set({ dimmed: Boolean(dimmed) });
}

// How much of the window's left and right edges is covered by panels, in
// pixels. The map fits itself into what is left.
export function setInsets({ left = 0, right = 0 }) {
  if (state.insets.left === left && state.insets.right === right) return;
  set({ insets: { left, right } });
}

export function setTheme(theme) {
  if (state.theme === theme) return;
  set({ theme: theme || 'nightline' });
}

// The lane under the pointer on the map, so its row can light up too.
export function setHover(id) {
  if (state.hoverId === (id ?? null)) return;
  set({ hoverId: id ?? null });
}

// Back to the whole country (double-click the map, or H).
export function goHome() {
  set({ homeTick: state.homeTick + 1, focusId: null });
}

export function onLaneClick(handler) {
  laneClick = handler;
  return () => {
    if (laneClick === handler) laneClick = null;
  };
}

export function clickLane(id) {
  if (laneClick) laneClick(id);
}

export function resetMapStore() {
  laneClick = null;
  set({ lanes: [], focusId: null, ripples: [], dimmed: false, insets: { left: 0, right: 0 }, theme: state.theme, hoverId: null, homeTick: 0 });
}

export const RIPPLE_MS = 2600;

export function useMapStore(selector) {
  return useSyncExternalStore(subscribe, () => selector(state));
}
