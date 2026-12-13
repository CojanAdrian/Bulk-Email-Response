import { useEffect, useState } from 'react';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

// One column of an odometer: a strip of 0-9 that slides to the digit.
function Column({ digit, delay }) {
  return (
    <span className="relative inline-block h-[1.1em] overflow-hidden align-bottom" style={{ width: '0.62em' }}>
      <span
        className="absolute inset-x-0 top-0 flex flex-col items-center motion-reduce:!transition-none"
        style={{
          transform: `translateY(${-digit * 1.1}em)`,
          transition: `transform 900ms var(--spring) ${delay}ms`,
        }}
      >
        {DIGITS.map((d) => (
          <span key={d} className="block h-[1.1em] leading-[1.1em]">
            {d}
          </span>
        ))}
      </span>
    </span>
  );
}

// A number whose digits roll like an odometer when it changes, column by
// column from the right, so a carry visibly ripples left. value is the text
// to show (already formatted, e.g. "$1,250" or "12 min"): only its digits
// roll, everything else stays put. On first show it rolls up from zeros.
function RollingNumber({ value, className = '' }) {
  const text = String(value ?? '');
  const [shown, setShown] = useState(() => text.replace(/\d/g, '0'));

  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(text));
    return () => cancelAnimationFrame(frame);
  }, [text]);

  // Line the shown text up with the real one from the right; a new leading
  // column starts at 0.
  const chars = text.split('');
  const from = shown.padStart(text.length, ' ').slice(-text.length);

  return (
    <span className={`inline-flex items-baseline whitespace-pre tabular-nums ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="inline-flex items-end">
        {chars.map((char, index) => {
          const place = chars.length - index;
          if (!/\d/.test(char)) {
            return (
              <span key={`c${place}`} className="inline-block h-[1.1em] overflow-hidden align-bottom leading-[1.1em]">
                {char}
              </span>
            );
          }
          const target = /\d/.test(from[index]) ? Number(from[index]) : 0;
          return <Column key={`d${place}`} digit={target} delay={Math.min(place, 6) * 45} />;
        })}
      </span>
    </span>
  );
}

export default RollingNumber;
