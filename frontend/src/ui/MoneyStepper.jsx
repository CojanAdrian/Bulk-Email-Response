import { useEffect, useRef, useState } from 'react';
import RollingNumber from './RollingNumber';

const STEP = 25;
const BIG_STEP = 100;

function money(value) {
  const n = Number(value);
  if (value === '' || value === null || value === undefined || Number.isNaN(n)) return '';
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

// A dollar field between a minus and a plus. Tap to move by $25; hold and
// it repeats faster, then moves by $100. The digits roll like an odometer
// while you are not typing; click the number to type an exact amount.
// value / onChange carry the plain string, like a number input.
function MoneyStepper({ id, value, onChange, ariaLabel, placeholder = '', className = '' }) {
  const [typing, setTyping] = useState(false);
  const hold = useRef(null);
  const current = useRef(value);
  current.current = value;

  useEffect(() => () => clearTimeout(hold.current), []);

  function bump(direction, size) {
    const base = Number(current.current) || 0;
    const next = Math.max(0, Math.round((base + direction * size) / size) * size);
    current.current = String(next);
    onChange(String(next));
  }

  function startHold(direction) {
    const began = Date.now();
    bump(direction, STEP);
    let wait = 380;
    const repeat = () => {
      const held = Date.now() - began;
      bump(direction, held > 1600 ? BIG_STEP : STEP);
      wait = Math.max(55, wait * 0.78);
      hold.current = setTimeout(repeat, wait);
    };
    hold.current = setTimeout(repeat, wait);
  }

  function stopHold() {
    clearTimeout(hold.current);
    hold.current = null;
  }

  const shown = money(value);
  const button =
    'grid h-8 w-8 shrink-0 select-none place-items-center rounded-full bg-control text-[15px] font-semibold text-text transition-[background-color,scale] duration-300 ease-spring hover:bg-control-hover active:scale-90';

  return (
    <div className={`flex items-center gap-1.5 rounded-xl border border-field-border bg-field px-1.5 py-1 focus-within:border-focus ${className}`}>
      <button
        type="button"
        aria-label={`Lower by $${STEP}`}
        onPointerDown={(event) => {
          event.preventDefault();
          startHold(-1);
        }}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && (event.preventDefault(), bump(-1, STEP))}
        className={button}
      >
        −
      </button>
      <div className="relative min-w-0 flex-1">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step="0.01"
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              bump(event.key === 'ArrowUp' ? 1 : -1, event.shiftKey ? BIG_STEP : STEP);
            }
          }}
          className={`w-full !border-0 !bg-transparent px-1 py-1 text-center text-[15px] font-semibold tabular-nums !shadow-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
            typing || !shown ? 'text-text' : 'text-transparent caret-transparent'
          }`}
        />
        {!typing && shown && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center text-[15px] font-semibold tracking-[-0.02em] text-text">
            <RollingNumber value={shown} />
          </span>
        )}
      </div>
      <button
        type="button"
        aria-label={`Raise by $${STEP}`}
        onPointerDown={(event) => {
          event.preventDefault();
          startHold(1);
        }}
        onPointerUp={stopHold}
        onPointerLeave={stopHold}
        onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && (event.preventDefault(), bump(1, STEP))}
        className={button}
      >
        +
      </button>
    </div>
  );
}

export default MoneyStepper;
