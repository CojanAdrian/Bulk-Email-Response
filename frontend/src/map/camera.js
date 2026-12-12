import { MAP_WIDTH, MAP_HEIGHT } from './geo';

// The tilted 3D view of the map. The map lies flat on the ground (x right,
// z toward the viewer); lanes arch up into y. A camera orbits a target
// point at a distance, turned by yaw and tilted by pitch (pitch near pi/2
// looks straight down).

export const HALF_W = MAP_WIDTH / 2;
export const HALF_H = MAP_HEIGHT / 2;

// Map units [x, y] (0..975, 0..610) -> ground [x, z] around the centre.
export const toGround = ([x, y]) => [x - HALF_W, y - HALF_H];

// Projects a world point to the screen, or null when it is behind the camera.
// view: { cx, cy, focal } where the target appears and how strong the lens is.
export function project(cam, view, x, y, z) {
  const px = x - cam.tx;
  const pz = z - cam.tz;
  const c = Math.cos(cam.yaw);
  const s = Math.sin(cam.yaw);
  const x1 = px * c - pz * s;
  const z1 = px * s + pz * c;
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const depth = cam.dist - y * sp - z1 * cp;
  if (depth < 30) return null;
  const k = view.focal / depth;
  return [view.cx + x1 * k, view.cy - (y * cp - z1 * sp) * k, k, depth];
}

// The whole country, fitted into the free part of the window.
export function overview(view, freeWidth, freeHeight) {
  // The coasts may run a little under the glass panels at each side.
  const fitW = (MAP_WIDTH * 0.8) / Math.max(320, freeWidth);
  const fitH = (MAP_HEIGHT * 1.05) / Math.max(240, freeHeight);
  return { tx: 0, tz: 18, yaw: 0, pitch: 0.98, dist: view.focal * Math.max(fitW, fitH) };
}

// A lane's ground ends, length and arch points (count + 1 of them).
export function laneArc(geometry, count = 48) {
  const a = toGround(geometry.A);
  const b = toGround(geometry.B);
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  const height = Math.max(12, length * 0.3);
  const points = [];
  for (let i = 0; i <= count; i += 1) {
    const t = i / count;
    points.push([a[0] + dx * t, 4 * height * t * (1 - t), a[1] + dz * t]);
  }
  return { a, b, length, height, points, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
}

// Flies to one lane: turned so the lane runs across the screen, tilted,
// and close enough that both ends fill the free space.
export function laneView(arc, currentYaw, view, freeWidth) {
  let yaw = Math.atan2(-(arc.b[1] - arc.a[1]), arc.b[0] - arc.a[0]);
  if (yaw > Math.PI / 2) yaw -= Math.PI;
  if (yaw < -Math.PI / 2) yaw += Math.PI;
  yaw = Math.max(-0.85, Math.min(0.85, yaw)) * 0.8 + 0.1;
  while (yaw - currentYaw > Math.PI) yaw -= 2 * Math.PI;
  while (yaw - currentYaw < -Math.PI) yaw += 2 * Math.PI;
  const avail = Math.max(300, freeWidth);
  const dist = Math.max(300, Math.min(1500, ((arc.length + 170) * view.focal) / avail));
  return { tx: arc.mid[0], tz: arc.mid[1] + arc.length * 0.05, yaw, pitch: 0.8, dist };
}

// Moves cam toward goal; returns true while anything is still moving.
export function ease(cam, goal, dt, rate = 3.2) {
  const k = 1 - Math.exp(-dt * rate);
  let moving = false;
  for (const key of ['tx', 'tz', 'yaw', 'pitch', 'dist']) {
    const delta = goal[key] - cam[key];
    const settled = key === 'dist' || key === 'tx' || key === 'tz' ? Math.abs(delta) < 0.05 : Math.abs(delta) < 0.0002;
    if (settled) cam[key] = goal[key];
    else {
      cam[key] += delta * k;
      moving = true;
    }
  }
  return moving;
}
