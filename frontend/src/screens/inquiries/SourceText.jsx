// The carrier's text with what AI read marked where it came from, each kind
// in its own colour. Point at a mark (or at its chip in the AI read) and
// both light up. While AI is reading, a small glowing orb scans the text.
// sources: entries from locateSources for this text (range may be null).
function SourceText({ text, sources = [], active = null, onActive, reading = false, className = '' }) {
  const marks = sources.filter((s) => s.range).sort((a, b) => a.range[0] - b.range[0]);
  const parts = [];
  let at = 0;
  marks.forEach((mark, index) => {
    const [start, end] = mark.range;
    if (start > at) parts.push(text.slice(at, start));
    const on = active === mark.key;
    parts.push(
      <mark
        key={mark.key}
        data-source={mark.key}
        onPointerEnter={() => onActive?.(mark.key)}
        onPointerLeave={() => onActive?.(null)}
        title={`${mark.label}, read by AI`}
        className="ai-mark rounded-[5px] px-[2px] text-text transition-[box-shadow,background-color] duration-200"
        style={{
          '--mark': mark.colour,
          animationDelay: `${index * 160}ms`,
          backgroundColor: on ? `rgb(${mark.colour} / 0.3)` : undefined,
          boxShadow: on ? `0 0 0 1.5px rgb(${mark.colour} / 0.9), 0 0 16px rgb(${mark.colour} / 0.35)` : undefined,
        }}
      >
        {text.slice(start, end)}
      </mark>
    );
    at = end;
  });
  if (at < text.length) parts.push(text.slice(at));

  return (
    <span className={`relative block ${reading ? 'ai-reading' : ''} ${className}`}>
      {parts}
      {reading && <span aria-hidden="true" className="ai-orb" />}
    </span>
  );
}

export default SourceText;
