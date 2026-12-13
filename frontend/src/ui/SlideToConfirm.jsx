import { useRef, useState } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';

const COMMIT_AT = 0.72;

// A handle you push across a track to send. It follows the pointer exactly;
// past the mark it takes over and finishes the trip itself, then runs
// onConfirm. Let go early and it springs home. A plain mouse click only
// nudges the handle to show it slides; Enter or Space on it sends at once,
// so the keyboard path stays one step.
function SlideToConfirm({ label, busyLabel = 'Sending…', busy = false, disabled = false, onConfirm, size = 'md', className = '' }) {
  const track = useRef(null);
  const x = useMotionValue(0);
  const [range, setRange] = useState(1);
  const [done, setDone] = useState(false);
  const fade = useTransform(x, [0, range * 0.6], [1, 0]);
  const fill = useTransform(x, (v) => v + (size === 'sm' ? 28 : 40));
  const dims = size === 'sm' ? { h: 'h-8', knob: 'h-6 w-6', text: 'text-[11.5px]', pad: 4, knobPx: 24 } : { h: 'h-11', knob: 'h-9 w-9', text: 'text-[13px]', pad: 4, knobPx: 36 };
  const locked = disabled || busy || done;

  function maxX() {
    const width = track.current?.offsetWidth || 0;
    return Math.max(1, width - dims.knobPx - dims.pad * 2);
  }

  function finish() {
    setDone(true);
    animate(x, maxX(), { type: 'spring', stiffness: 500, damping: 40 });
    Promise.resolve(onConfirm?.()).finally(() => {
      setDone(false);
      animate(x, 0, { type: 'spring', stiffness: 300, damping: 30, delay: 0.25 });
    });
  }

  function onPointerDown(event) {
    if (locked) return;
    event.preventDefault();
    const start = event.clientX - x.get();
    const limit = maxX();
    setRange(limit);
    const target = event.currentTarget;
    target.setPointerCapture?.(event.pointerId);
    function move(e) {
      x.set(Math.max(0, Math.min(limit, e.clientX - start)));
      if (x.get() >= limit * COMMIT_AT) {
        cleanup();
        finish();
      }
    }
    function up() {
      cleanup();
      if (x.get() < limit * COMMIT_AT) animate(x, 0, { type: 'spring', stiffness: 520, damping: 28 });
    }
    function cleanup() {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
    }
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  }

  function onClick(event) {
    if (locked) return;
    if (event.detail === 0) {
      finish();
      return;
    }
    // A mouse click: hop forward a little to show it wants a slide.
    if (x.get() < 2) animate(x, [0, 22, 0], { duration: 0.55, ease: [0.32, 0.72, 0, 1] });
  }

  return (
    <div
      ref={track}
      className={`relative ${dims.h} select-none overflow-hidden rounded-full bg-control shadow-[inset_0_0_0_1px_rgb(var(--color-control-border))] ${disabled ? 'opacity-50' : ''} ${className}`}
    >
      <motion.span aria-hidden="true" style={{ width: fill }} className="bg-accent absolute inset-y-0 left-0 rounded-full opacity-25" />
      <motion.span aria-hidden="true" style={{ opacity: busy ? 1 : fade }} className={`pointer-events-none absolute inset-0 grid place-items-center pl-8 font-semibold text-text-muted ${dims.text}`}>
        <span className="motion-safe:animate-[slide-hint_2.4s_ease-in-out_infinite] bg-[linear-gradient(90deg,rgb(var(--color-text-muted))_40%,rgb(var(--color-text))_50%,rgb(var(--color-text-muted))_60%)] bg-[length:200%_100%] bg-clip-text text-transparent">
          {busy ? busyLabel : `Slide to ${label.toLowerCase()}`}
        </span>
      </motion.span>
      <motion.button
        type="button"
        aria-label={label}
        disabled={disabled || busy}
        onPointerDown={onPointerDown}
        onClick={onClick}
        style={{ x, top: dims.pad, left: dims.pad }}
        className={`bg-accent absolute ${dims.knob} grid cursor-grab touch-none place-items-center rounded-full text-accent-ink shadow-[0_4px_14px_rgba(0,0,0,0.45)] active:cursor-grabbing disabled:cursor-default`}
      >
        {busy ? (
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
        ) : (
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 10h11M11 5l5 5-5 5" />
          </svg>
        )}
      </motion.button>
    </div>
  );
}

export default SlideToConfirm;
