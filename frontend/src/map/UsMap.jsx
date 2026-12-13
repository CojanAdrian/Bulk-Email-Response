import { useEffect, useRef } from 'react';
import { geoPath } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import { MAP_WIDTH, MAP_HEIGHT } from './geo';
import { getState, useMapStore, setHover, clickLane, goHome, RIPPLE_MS } from './mapStore';
import { project, overview, laneArc, laneView, ease, toGround } from './camera';
import { paletteFor } from './palettes';
import { US_STATE_NAMES } from '../lib/usStates';

const DOT_SPACING = 7;
const TOP_BAR = 72;
const BOTTOM_BAR = 96;
const MAX_HUBS = 28;
const LABEL_FAMILY = '"Inter Variable", Inter, sans-serif';
const ABBREVIATION = Object.fromEntries(Object.entries(US_STATE_NAMES).map(([code, name]) => [name, code]));
const INTERACTIVE = 'button,a,input,textarea,select,label,summary,[role],[tabindex],[contenteditable="true"]';

// The state shapes are heavy, so they load after first paint. Everything
// is turned into ground points once: the dot field, the state borders and
// coastline as polylines, and each state's code at its largest piece.
async function loadShapes() {
  const { default: us } = await import('us-atlas/states-albers-10m.json');
  const path = geoPath();
  const nation = feature(us, us.objects.nation);
  const nationPath = new Path2D(path(nation));
  const probe = document.createElement('canvas').getContext('2d');
  const dots = [];
  for (let y = 4; y < MAP_HEIGHT; y += DOT_SPACING) {
    for (let x = 4; x < MAP_WIDTH; x += DOT_SPACING) {
      if (probe.isPointInPath(nationPath, x, y)) dots.push(toGround([x, y]));
    }
  }
  const lines = (geometry) => {
    const out = [];
    const add = (ring) => out.push(ring.map((point) => toGround(point)));
    if (geometry.type === 'MultiLineString') geometry.coordinates.forEach(add);
    else if (geometry.type === 'LineString') add(geometry.coordinates);
    else if (geometry.type === 'MultiPolygon') geometry.coordinates.forEach((polygon) => polygon.forEach(add));
    else if (geometry.type === 'Polygon') geometry.coordinates.forEach(add);
    return out;
  };
  const coast = nation.features ? nation.features.flatMap((f) => lines(f.geometry)) : lines(nation.geometry);
  const borders = lines(mesh(us, us.objects.states, (a, b) => a !== b));
  const labels = [];
  for (const state of feature(us, us.objects.states).features) {
    const code = ABBREVIATION[state.properties.name];
    if (!code || code === 'DC') continue;
    const pieces = state.geometry.type === 'MultiPolygon' ? state.geometry.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates })) : [state.geometry];
    const largest = pieces.reduce((best, piece) => (path.area(piece) > path.area(best) ? piece : best));
    const area = path.area(largest);
    labels.push({ at: toGround(path.centroid(largest)), text: code, size: area < 250 ? 6.5 : area < 1200 ? 8.5 : 11 });
  }
  return { dots, coast, borders, labels };
}

// True when the pointer is over the map itself and not over a panel,
// button or text: only then do drags, wheel and clicks steer the map.
// boundary: the element the map is drawn in (its own background is the map's).
function overEmptySpace(target, boundary) {
  let el = target;
  while (el && el !== boundary && el !== document.body && el !== document.documentElement) {
    if (el.tagName === 'CANVAS') return true;
    if (el.matches?.(INTERACTIVE)) return false;
    const style = getComputedStyle(el);
    if (style.backgroundColor && !/rgba\(.*,\s*0\)$|transparent/.test(style.backgroundColor)) return false;
    if (style.backgroundImage !== 'none' || (style.backdropFilter && style.backdropFilter !== 'none')) return false;
    el = el.parentElement;
  }
  return true;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The United States in 3D: a tilted field of dots with the board's lanes
// arching over it. The camera flies to the open lane; drag to turn, scroll
// to zoom, double-click for the whole country, click a lane to open it.
// It fits itself into the part of the window the panels leave free.
function UsMap() {
  const canvasRef = useRef(null);
  const dimmed = useMapStore((s) => s.dimmed);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const still = () => document.documentElement.classList.contains('reduce-motion') || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    const cam = { tx: 0, tz: 60, yaw: -0.45, pitch: 1.22, dist: 2600 };
    let goal = { ...cam };
    const view = { cx: 0, cy: 0, focal: 900 };
    const arcs = new Map(); // lane id -> arc, rebuilt when the lanes change
    let lanesRef = null;
    let shapes = null;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let frameId = 0;
    let cancelled = false;
    let last = performance.now();
    let focusAt = 0;
    let lastFocus = null;
    let lastHome = 0;
    let userSteered = false;
    let lastInput = 0;
    let pointer = null; // { x, y } over empty space
    let drag = null;
    let hover = null;
    let screenLanes = new Map(); // id -> projected points, for hit testing
    let frameCount = 0;

    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      view.focal = height * 1.05;
    }

    function free() {
      const { insets } = getState();
      const left = insets.left;
      const right = Math.max(left + 300, width - insets.right);
      return { left, right, width: right - left, height: height - TOP_BAR - BOTTOM_BAR };
    }

    function syncLanes(lanes) {
      if (lanes === lanesRef) return;
      lanesRef = lanes;
      arcs.clear();
      for (const lane of lanes) arcs.set(lane.id, laneArc(lane.geometry));
    }

    function aim(now) {
      const { focusId, homeTick } = getState();
      const area = free();
      view.cx = (area.left + area.right) / 2;
      view.cy = TOP_BAR + area.height * 0.52;
      if (homeTick !== lastHome) {
        lastHome = homeTick;
        userSteered = false;
      }
      if (focusId !== lastFocus) {
        lastFocus = focusId;
        focusAt = now;
        userSteered = false;
      }
      if (userSteered) return;
      const arc = focusId !== null ? arcs.get(focusId) : null;
      goal = arc ? laneView(arc, cam.yaw, view, area.width) : overview(view, area.width, area.height);
    }

    function polyline(points) {
      ctx.beginPath();
      let on = false;
      for (const [x, z] of points) {
        const p = project(cam, view, x, 0, z);
        if (!p) {
          on = false;
          continue;
        }
        if (on) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
        on = true;
      }
      ctx.stroke();
    }

    function drawLand(pal, focusArc, reveal) {
      const far = cam.dist * 1.8;
      const buckets = [[], [], [], [], []];
      const lit = [];
      const scale = view.focal / 900;
      for (const d of shapes.dots) {
        const p = project(cam, view, d[0], 0, d[1]);
        if (!p || p[0] < -8 || p[0] > width + 8 || p[1] < -8 || p[1] > height + 8) continue;
        const fade = Math.max(0, Math.min(1, (far - p[3]) / (far * 0.55)));
        const r = Math.max(0.7, 1.3 * scale * (cam.dist / p[3]));
        if (focusArc) {
          const da = Math.hypot(d[0] - focusArc.a[0], d[1] - focusArc.a[1]);
          const db = Math.hypot(d[0] - focusArc.b[0], d[1] - focusArc.b[1]);
          const m = Math.min(da, db);
          if (m < 40) {
            lit.push([p[0], p[1], r * (1 + (1 - m / 40) * 0.6), (1 - m / 40) * reveal, da < db]);
            continue;
          }
        }
        buckets[Math.min(4, Math.floor(fade * 5))].push(p[0] - r / 2, p[1] - r / 2, r);
      }
      buckets.forEach((list, i) => {
        if (!list.length) return;
        const alpha = 0.06 + i * 0.07;
        if (pal.dot2 && pal.dot2 !== pal.dot) {
          // West to east, the land fades from the theme's one tint into its other.
          const wash = ctx.createLinearGradient(0, 0, width, height * 0.35);
          wash.addColorStop(0.1, `rgba(${pal.dot},${alpha})`);
          wash.addColorStop(0.9, `rgba(${pal.dot2},${alpha})`);
          ctx.fillStyle = wash;
        } else {
          ctx.fillStyle = `rgba(${pal.dot},${alpha})`;
        }
        ctx.beginPath();
        for (let j = 0; j < list.length; j += 3) ctx.rect(list[j], list[j + 1], list[j + 2], list[j + 2]);
        ctx.fill();
      });
      for (const [x, y, r, g, isOrigin] of lit) {
        ctx.fillStyle = `rgba(${isOrigin ? pal.a : pal.b},${0.25 + g * 0.65})`;
        ctx.fillRect(x - r / 2, y - r / 2, r, r);
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(${pal.line},0.09)`;
      shapes.borders.forEach(polyline);
      ctx.strokeStyle = `rgba(${pal.line},0.2)`;
      shapes.coast.forEach(polyline);

      // State codes, flat on the ground, only while the view is wide.
      const labelAlpha = Math.max(0, Math.min(0.42, (cam.dist - 500) / 1400));
      if (labelAlpha > 0.02) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = `rgba(${pal.label},${labelAlpha})`;
        for (const label of shapes.labels) {
          const p = project(cam, view, label.at[0], 0, label.at[1]);
          if (!p) continue;
          const size = Math.max(6, Math.min(13, label.size * p[2]));
          ctx.font = `700 ${size.toFixed(1)}px ${LABEL_FAMILY}`;
          ctx.fillText(label.text, p[0], p[1]);
        }
      }
    }

    // Light columns where loads pick up, taller for more loads.
    function drawHubs(pal, lanes, focusId) {
      const byPlace = new Map();
      for (const lane of lanes) {
        const arc = arcs.get(lane.id);
        if (!arc) continue;
        const key = `${Math.round(arc.a[0] / 6)}:${Math.round(arc.a[1] / 6)}`;
        const hub = byPlace.get(key) || { at: arc.a, count: 0, gold: false, focused: false };
        hub.count += 1;
        hub.gold = hub.gold || lane.gold || lane.star;
        hub.focused = hub.focused || lane.id === focusId;
        byPlace.set(key, hub);
      }
      const hubs = [...byPlace.values()].sort((a, b) => b.count - a.count).slice(0, MAX_HUBS);
      for (const hub of hubs) {
        const h = Math.min(80, 8 + hub.count * 7);
        const base = project(cam, view, hub.at[0], 0, hub.at[1]);
        const top = project(cam, view, hub.at[0], h, hub.at[1]);
        if (!base || !top) continue;
        const colour = hub.focused ? pal.a : hub.gold ? pal.gold : pal.lane;
        const alpha = focusId !== null && !hub.focused ? 0.35 : 0.85;
        const g = ctx.createLinearGradient(base[0], base[1], top[0], top[1]);
        g.addColorStop(0, `rgba(${colour},${alpha})`);
        g.addColorStop(1, `rgba(${colour},0)`);
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(1.5, 4 * base[2] * (cam.dist / 900));
        ctx.beginPath();
        ctx.moveTo(base[0], base[1]);
        ctx.lineTo(top[0], top[1]);
        ctx.stroke();
      }
    }

    function drawLanes(pal, lanes, focusId, now, reveal, moving) {
      screenLanes = new Map();
      const crowd = lanes.length;
      const rest = Math.max(0.1, Math.min(0.55, 16 / Math.max(crowd, 1)));
      const ordered = [...lanes].sort((a, b) => (a.id === focusId) - (b.id === focusId) || (a.id === hover) - (b.id === hover));
      ctx.lineCap = 'round';
      for (const lane of ordered) {
        const arc = arcs.get(lane.id);
        if (!arc) continue;
        const focused = lane.id === focusId;
        const hovered = lane.id === hover;
        const special = lane.gold || lane.star;
        const pts = arc.points.map(([x, y, z]) => project(cam, view, x, y, z));
        screenLanes.set(lane.id, pts);
        const n = focused ? Math.max(2, Math.round(pts.length * (1 - Math.pow(1 - reveal, 3)))) : pts.length;
        const stroke = (w, style) => {
          ctx.lineWidth = w;
          ctx.strokeStyle = style;
          ctx.beginPath();
          let on = false;
          for (let i = 0; i < n; i += 1) {
            const p = pts[i];
            if (!p) {
              on = false;
              continue;
            }
            if (on) ctx.lineTo(p[0], p[1]);
            else ctx.moveTo(p[0], p[1]);
            on = true;
          }
          ctx.stroke();
        };
        if (focused) {
          const a = pts[0];
          const b = pts[pts.length - 1];
          let style = `rgb(${pal.a})`;
          if (a && b) {
            style = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
            style.addColorStop(0, `rgb(${pal.a})`);
            style.addColorStop(1, `rgb(${pal.b})`);
          }
          stroke(16, `rgba(${pal.a},0.1)`);
          stroke(7, `rgba(${pal.b},0.16)`);
          stroke(2.6, style);
        } else {
          const colour = special ? pal.gold : pal.lane;
          const dim = focusId !== null;
          const alpha = hovered ? 0.95 : dim ? Math.min(rest, 0.22) : special ? Math.max(rest, 0.6) : rest;
          stroke(hovered ? 2.4 : special ? 1.6 : 1.2, `rgba(${colour},${alpha})`);
        }
        // Light travelling along the open lane, and along starred lanes.
        if (still() || (!focused && !lane.star) || moving > 1) continue;
        const comets = focused ? 3 : 1;
        for (let j = 0; j < comets; j += 1) {
          const t = (now / (focused ? 2600 : 5200) + (Math.abs(lane.id) % 97) / 97 + j / comets) % 1;
          const idx = t * (pts.length - 1);
          const i0 = Math.floor(idx);
          if (focused && idx > n - 1) continue;
          const p0 = pts[i0];
          const p1 = pts[Math.min(pts.length - 1, i0 + 1)];
          if (!p0 || !p1) continue;
          const f = idx - i0;
          const x = p0[0] + (p1[0] - p0[0]) * f;
          const y = p0[1] + (p1[1] - p0[1]) * f;
          const fade = Math.sin(t * Math.PI);
          const colour = focused ? pal.b : pal.gold;
          const g = ctx.createRadialGradient(x, y, 0, x, y, focused ? 13 : 8);
          g.addColorStop(0, `rgba(255,255,255,${fade})`);
          g.addColorStop(0.3, `rgba(${colour},${0.6 * fade})`);
          g.addColorStop(1, `rgba(${colour},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, focused ? 13 : 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    function pill(pal, x, y, text, sub) {
      ctx.font = `600 12px ${LABEL_FAMILY}`;
      const w1 = ctx.measureText(text).width;
      ctx.font = `500 10.5px ${LABEL_FAMILY}`;
      const w2 = sub ? ctx.measureText(sub).width : 0;
      const w = Math.max(w1, w2) + 20;
      const h = sub ? 36 : 24;
      const left = Math.round(x - w / 2);
      const top = Math.round(y - h - 12);
      ctx.fillStyle = 'rgba(10,10,12,0.78)';
      roundRect(ctx, left, top, w, h, 10);
      ctx.fill();
      ctx.strokeStyle = `rgba(${pal.label},0.16)`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = `rgb(${pal.label})`;
      ctx.font = `600 12px ${LABEL_FAMILY}`;
      ctx.fillText(text, x, top + 16);
      if (sub) {
        ctx.fillStyle = `rgba(${pal.label},0.6)`;
        ctx.font = `500 10.5px ${LABEL_FAMILY}`;
        ctx.fillText(sub, x, top + 29);
      }
      ctx.fillStyle = `rgb(${pal.label})`;
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawFocusLabels(pal, lane, arc, reveal) {
      if (reveal < 0.6) return;
      const a = project(cam, view, arc.a[0], 0, arc.a[1]);
      const b = project(cam, view, arc.b[0], 0, arc.b[1]);
      ctx.globalAlpha = Math.min(1, (reveal - 0.6) / 0.3);
      if (a && lane.fromLabel) pill(pal, a[0], a[1], String(lane.fromLabel), 'Pickup');
      if (b && lane.toLabel) pill(pal, b[0], b[1], String(lane.toLabel), lane.miles ? `${lane.miles.toLocaleString()} mi` : 'Delivery');
      ctx.globalAlpha = 1;
    }

    function drawRipples(pal, ripples, now) {
      for (const wave of ripples) {
        const age = (now - wave.startedAt) / RIPPLE_MS;
        if (age < 0 || age > 1) continue;
        const [gx, gz] = toGround([wave.x, wave.y]);
        ctx.strokeStyle = `rgba(${pal.a},${0.8 * (1 - age)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i <= 40; i += 1) {
          const angle = (i / 40) * Math.PI * 2;
          const r = 6 + age * 120;
          const p = project(cam, view, gx + Math.cos(angle) * r, 0, gz + Math.sin(angle) * r);
          if (!p) continue;
          if (i) ctx.lineTo(p[0], p[1]);
          else ctx.moveTo(p[0], p[1]);
        }
        ctx.stroke();
      }
    }

    function drawTooltip(pal, lanes) {
      if (hover === null || !pointer || drag) return;
      const lane = lanes.find((l) => l.id === hover);
      if (!lane) return;
      const text = `${lane.fromLabel || '?'} → ${lane.toLabel || '?'}`;
      const sub = lane.miles ? `${lane.miles.toLocaleString()} mi · click to open` : 'Click to open';
      ctx.font = `600 12px ${LABEL_FAMILY}`;
      const w = Math.max(ctx.measureText(text).width, 120) + 20;
      const x = Math.min(width - w - 8, pointer.x + 14);
      const y = Math.min(height - 48, pointer.y + 16);
      ctx.fillStyle = 'rgba(10,10,12,0.86)';
      roundRect(ctx, x, y, w, 38, 10);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillStyle = `rgb(${pal.label})`;
      ctx.fillText(text, x + 10, y + 16);
      ctx.font = `500 10.5px ${LABEL_FAMILY}`;
      ctx.fillStyle = `rgba(${pal.label},0.6)`;
      ctx.fillText(sub, x + 10, y + 30);
    }

    function nearestLane(x, y) {
      let best = null;
      let bestDistance = 12;
      for (const [id, pts] of screenLanes) {
        for (const p of pts) {
          if (!p) continue;
          const d = Math.hypot(p[0] - x, p[1] - y);
          if (d < bestDistance) {
            bestDistance = d;
            best = id;
          }
        }
      }
      return best;
    }

    function frame(now) {
      frameId = requestAnimationFrame(frame);
      if (document.hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { lanes, focusId, ripples, theme } = getState();
      syncLanes(lanes);
      aim(now);
      const calm = still();
      const idle = !calm && now - lastInput > 4000 && !drag && !userSteered;
      const swayGoal = idle && focusId === null ? { ...goal, yaw: goal.yaw + Math.sin(now / 7000) * 0.06 } : goal;
      const moving = calm ? (Object.assign(cam, goal), 0) : ease(cam, swayGoal, dt) ? 1 : 0;
      const reveal = calm ? 1 : Math.min(1, (now - focusAt) / 1100);
      const liveRipples = ripples.filter((r) => now - r.startedAt < RIPPLE_MS);
      const animated = moving || reveal < 1 || liveRipples.length || focusId !== null || lanes.some((l) => l.star) || hover !== null;
      // Nothing moving: draw at a calm rate to save battery.
      frameCount += 1;
      if (!animated && frameCount % 4 !== 0) return;

      const pal = paletteFor(theme);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const glow = ctx.createRadialGradient(view.cx, view.cy, 0, view.cx, view.cy, width * 0.55);
      glow.addColorStop(0, `rgba(${pal.glow},0.05)`);
      glow.addColorStop(1, `rgba(${pal.glow},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
      if (!shapes) return;

      const focusArc = focusId !== null ? arcs.get(focusId) : null;
      drawLand(pal, focusArc, reveal);
      drawHubs(pal, lanes, focusId);
      drawLanes(pal, lanes, focusId, now, reveal, moving);
      if (liveRipples.length) drawRipples(pal, liveRipples, now);
      if (focusArc) drawFocusLabels(pal, lanes.find((l) => l.id === focusId), focusArc, reveal);
      drawTooltip(pal, lanes);
    }

    // ---- Steering: only over empty map, never over panels ----
    function setCursor(value) {
      document.body.style.cursor = value;
    }
    function onPointerMove(event) {
      if (drag) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        drag.x = event.clientX;
        drag.y = event.clientY;
        if (drag.moved > 4) {
          userSteered = true;
          goal = { ...goal, yaw: goal.yaw + dx * 0.005, pitch: Math.max(0.42, Math.min(1.35, goal.pitch - dy * 0.004)) };
          setCursor('grabbing');
        }
        lastInput = performance.now();
        return;
      }
      if (event.pointerType === 'touch' || !overEmptySpace(event.target, canvas.parentElement)) {
        if (pointer) {
          pointer = null;
          hover = null;
          setHover(null);
          setCursor('');
        }
        return;
      }
      pointer = { x: event.clientX, y: event.clientY };
      const id = nearestLane(event.clientX, event.clientY);
      if (id !== hover) {
        hover = id;
        setHover(id);
      }
      setCursor(id !== null ? 'pointer' : 'grab');
    }
    function onPointerDown(event) {
      if (event.button !== 0 || event.pointerType === 'touch' || !overEmptySpace(event.target, canvas.parentElement)) return;
      drag = { x: event.clientX, y: event.clientY, moved: 0 };
      lastInput = performance.now();
    }
    function onPointerUp(event) {
      const d = drag;
      drag = null;
      if (!d) return;
      setCursor(pointer ? 'grab' : '');
      if (d.moved < 5) {
        const id = nearestLane(event.clientX, event.clientY);
        if (id !== null) clickLane(id);
      }
    }
    function onWheel(event) {
      // A page that scrolls keeps its scrolling; the map zooms only on fixed screens.
      const page = document.scrollingElement || document.documentElement;
      if (page.scrollHeight > window.innerHeight + 4) return;
      if (event.ctrlKey || !overEmptySpace(event.target, canvas.parentElement)) return;
      event.preventDefault();
      userSteered = true;
      lastInput = performance.now();
      goal = { ...goal, dist: Math.max(220, Math.min(3400, goal.dist * Math.exp(event.deltaY * 0.0012))) };
    }
    function onDoubleClick(event) {
      if (!overEmptySpace(event.target, canvas.parentElement)) return;
      goHome();
    }

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('dblclick', onDoubleClick);
    loadShapes()
      .then((loaded) => {
        if (!cancelled) shapes = loaded;
      })
      .catch((err) => console.error('Map shapes failed to load:', err));
    frameId = requestAnimationFrame(frame);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      setCursor('');
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('dblclick', onDoubleClick);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 h-full w-full transition-opacity duration-700 ease-soft ${dimmed ? 'opacity-40' : 'opacity-100'}`}
    />
  );
}

export default UsMap;
