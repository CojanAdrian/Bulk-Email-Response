import { useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useMotionValueEvent } from 'framer-motion';
import RollingNumber from './RollingNumber';

const STEP_MIN = 15;
const STEPS = (24 * 60) / STEP_MIN;
const GAP = 9; // px between 15-minute ticks

function toMinutes(time) {
  if (!time || !/^\d{1,2}:\d{2}/.test(time)) return null;
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function toTime(minutes) {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function spoken(minutes) {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return { clock: `${hour12}:${String(m % 60).padStart(2, '0')}`, half: h < 12 ? 'AM' : 'PM' };
}

// A time over a ruler: drag the ruler under the centre mark and the time
// rolls with it, or fling it and it coasts and settles on the nearest
// quarter hour. Arrow keys move 15 minutes, Page Up/Down an hour.
// value / onChange use "HH:MM" like <input type="time">.
function TimeScrubber({ value, onChange, label = 'Time' }) {
  const box = useRef(null);
  const [width, setWidth] = useState(280);
  const start = toMinutes(value) ?? 9 * 60;
  const offset = useMotionValue(-(start / STEP_MIN) * GAP);
  const [live, setLive] = useState(start);
  const dragging = useRef(false);

  useEffect(() => {
    if (box.current) setWidth(box.current.offsetWidth);
  }, []);

  // Follow outside changes (a quick-time chip, the exact field).
  useEffect(() => {
    const minutes = toMinutes(value);
    if (minutes === null || dragging.current) return;
    animate(offset, -(minutes / STEP_MIN) * GAP, { type: 'spring', stiffness: 260, damping: 30 });
  }, [value, offset]);

  useMotionValueEvent(offset, 'change', (v) => {
    const minutes = Math.max(0, Math.min(STEPS - 1, Math.round(-v / GAP))) * STEP_MIN;
    setLive((prev) => (prev === minutes ? prev : minutes));
  });

  function settle(target) {
    const step = Math.max(0, Math.min(STEPS - 1, Math.round(-target / GAP)));
    animate(offset, -step * GAP, { type: 'spring', stiffness: 320, damping: 32 });
    const next = toTime(step * STEP_MIN);
    if (next !== value) onChange(next);
  }

  function onPointerDown(event) {
    event.preventDefault();
    dragging.current = true;
    const target = event.currentTarget;
    target.setPointerCapture?.(event.pointerId);
    const from = event.clientX - offset.get();
    let lastX = event.clientX;
    let lastT = performance.now();
    let velocity = 0;
    function move(e) {
      const now = performance.now();
      // Smoothed, so one jumpy pointer event does not decide the fling.
      velocity = velocity * 0.6 + ((e.clientX - lastX) / Math.max(8, now - lastT)) * 0.4;
      lastX = e.clientX;
      lastT = now;
      offset.set(Math.max(-(STEPS - 1) * GAP, Math.min(0, e.clientX - from)));
    }
    function up() {
      dragging.current = false;
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      // Coast: carry on in the direction of the fling, then land on a tick.
      // A fast flick coasts up to about two hours; a slow drag barely at all.
      const fling = Math.max(-1, Math.min(1, velocity));
      settle(offset.get() + (Math.abs(fling) > 0.25 ? fling * 120 : 0));
    }
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  }

  function onKeyDown(event) {
    const moves = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 4, PageDown: -4 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    settle(offset.get() - moves[event.key] * GAP);
  }

  const { clock, half } = spoken(live);
  const ticks = [];
  for (let i = 0; i < STEPS; i += 1) ticks.push(i);

  return (
    <div className="select-none">
      <div className="mb-1.5 flex items-baseline justify-center gap-1.5 font-display text-[26px] font-bold tracking-[-0.04em] text-text">
        <RollingNumber value={clock} />
        <span className="text-[13px] font-semibold tracking-normal text-text-muted">{half}</span>
      </div>
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={1439}
        aria-valuenow={live}
        aria-valuetext={`${clock} ${half}`}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        className="relative h-12 cursor-grab touch-none overflow-hidden rounded-2xl bg-field shadow-[inset_0_0_0_1px_rgb(var(--color-field-border))] active:cursor-grabbing [mask-image:linear-gradient(90deg,transparent,black_22%,black_78%,transparent)]"
      >
        <motion.div className="absolute inset-y-0" style={{ x: offset, left: width / 2 }}>
          {ticks.map((i) => {
            const hour = i % 4 === 0;
            const h = (i / 4) % 24;
            return (
              <span key={i} className="absolute top-2" style={{ left: i * GAP }}>
                <span className={`block w-px -translate-x-1/2 rounded-full ${hour ? 'h-4 bg-text/60' : i % 2 === 0 ? 'h-2.5 bg-text/30' : 'h-1.5 bg-text/20'}`} />
                {hour && h % 2 === 0 && (
                  <span className="absolute top-5 -translate-x-1/2 whitespace-nowrap text-[9.5px] font-semibold tabular-nums text-text-muted">
                    {h === 0 ? '12a' : h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`}
                  </span>
                )}
              </span>
            );
          })}
        </motion.div>
        <span aria-hidden="true" className="bg-accent pointer-events-none absolute left-1/2 top-1 h-[26px] w-[3px] -translate-x-1/2 rounded-full shadow-[0_0_12px_rgb(var(--color-accent)/0.7)]" />
      </div>
    </div>
  );
}

export default TimeScrubber;
