import { AnimatePresence, motion } from 'framer-motion';

const PILL_HEIGHT = 38;
const GAP = 6;
const PEEK = 7;

// Earlier notices still on their timers, tucked under the island like a
// deck: each one a little smaller and dimmer, showing only its edge. Point
// at the island (fanned) and they spread out into a readable list, each
// with its own Undo or close. notices: newest first.
function NoticeStack({ notices, onDismiss, fanned = false }) {
  return (
    <div
      aria-label={notices.length ? `${notices.length} earlier message${notices.length === 1 ? '' : 's'}` : undefined}
      className="pointer-events-none absolute inset-x-0 top-full"
      style={{ height: fanned ? notices.length * (PILL_HEIGHT + GAP) + GAP : notices.length * PEEK + 4 }}
    >
      <AnimatePresence initial={false}>
        {notices.map((notice, index) => {
          const depth = index + 1;
          return (
            <motion.div
              key={notice.id}
              role="status"
              layout
              initial={{ opacity: 0, y: -PILL_HEIGHT, scale: 0.9 }}
              animate={
                fanned
                  ? { opacity: 1, y: GAP + index * (PILL_HEIGHT + GAP), scale: 1 }
                  : { opacity: Math.max(0.25, 0.85 - index * 0.22), y: -PILL_HEIGHT + depth * PEEK, scale: 1 - depth * 0.05 }
              }
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.18 } }}
              transition={{ type: 'spring', stiffness: 420, damping: 32, delay: fanned ? index * 0.03 : 0 }}
              style={{
                zIndex: -depth,
                height: PILL_HEIGHT,
                transformOrigin: 'top center',
                // Folded, each card behind is a shade lighter so its edge reads as a layer.
                backgroundColor: fanned ? 'rgb(0 0 0)' : `rgb(${30 - index * 6} ${30 - index * 6} ${32 - index * 6})`,
              }}
              className={`absolute inset-x-0 top-0 flex items-center justify-between gap-3 rounded-[22px] px-[15px] text-xs font-medium shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.2),0_14px_40px_rgba(0,0,0,0.6)] transition-[background-color] duration-300 ${
                fanned ? 'pointer-events-auto' : ''
              }`}
            >
              <span className={`flex min-w-0 items-center gap-2 text-text transition-opacity duration-200 ${fanned ? 'opacity-100' : 'opacity-0'}`}>
                <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${notice.tone === 'error' ? 'bg-hot' : 'bg-success'}`} />
                <span className="truncate">{notice.title}</span>
              </span>
              <span className={`flex shrink-0 items-center gap-1.5 transition-opacity duration-200 ${fanned ? 'opacity-100' : 'opacity-0'}`}>
                {notice.action ? (
                  <button
                    type="button"
                    tabIndex={fanned ? 0 : -1}
                    onClick={() => {
                      onDismiss(notice.id);
                      notice.action.onClick();
                    }}
                    className="rounded-full bg-white/[0.14] px-3 py-1 font-semibold text-text transition-colors hover:bg-white/25"
                  >
                    {notice.action.label}
                  </button>
                ) : (
                  notice.detail && <span className="font-semibold text-text-muted">{notice.detail}</span>
                )}
                <button
                  type="button"
                  tabIndex={fanned ? 0 : -1}
                  aria-label={`Close: ${notice.title}`}
                  onClick={() => onDismiss(notice.id)}
                  className="-mr-1.5 grid h-6 w-6 place-items-center rounded-full text-text-muted transition-colors hover:bg-white/10 hover:text-text"
                >
                  ✕
                </button>
              </span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export default NoticeStack;
