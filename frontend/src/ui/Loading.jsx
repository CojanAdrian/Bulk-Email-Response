// The one way a part of a screen says it is still loading: three soft dots
// and a few words, the same everywhere.
function Loading({ children = 'Loading', className = '' }) {
  return (
    <p role="status" className={`flex items-center gap-2 text-sm text-text-muted ${className}`}>
      <span aria-hidden="true" className="flex gap-[3px]">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1 w-1 animate-pulse rounded-full bg-current" style={{ animationDelay: `${i * 160}ms` }} />
        ))}
      </span>
      <span>{children}…</span>
    </p>
  );
}

export default Loading;
