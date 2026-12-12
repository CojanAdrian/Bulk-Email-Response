import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { listFollowUps, finishFollowUp, snoozeFollowUp } from '../api/assist';
import { subscribe } from '../lib/liveSocket';
import { CloseButton } from '../ui/Sheet';

const CHECK_MS = 60000;

function dueText(dueAt) {
  const date = new Date(dueAt);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.round((date.getTime() - Date.now()) / 60000);
  if (minutes <= 0) return 'now';
  if (minutes < 60) return `in ${minutes} min`;
  const sameDay = date.toDateString() === new Date().toDateString();
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return sameDay ? `at ${time}` : `${date.toLocaleDateString('en-US', { weekday: 'short' })} ${time}`;
}

// Your open reminders, kept fresh, and a nudge in the island when one is due.
export function useReminders(notify) {
  const [items, setItems] = useState([]);
  const nudged = useRef(new Set());

  const refresh = useCallback(() => {
    Promise.resolve()
      .then(() => listFollowUps())
      .then((data) => setItems(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const off = subscribe('followups:changed', refresh);
    const offResync = subscribe('resync', refresh);
    const timer = setInterval(refresh, CHECK_MS);
    return () => {
      off();
      offResync();
      clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    const due = items.find((item) => new Date(item.due_at).getTime() <= Date.now() && !nudged.current.has(`${item.id}-${item.due_at}`));
    if (!due) return;
    nudged.current.add(`${due.id}-${due.due_at}`);
    notify({
      tone: 'success',
      title: `Reminder: ${due.note}`,
      action: { label: 'Done', onClick: () => finishFollowUp(due.id).then(refresh).catch(() => {}) },
    });
  }, [items, notify, refresh]);

  const dueCount = items.filter((item) => new Date(item.due_at).getTime() <= Date.now()).length;
  return { items, dueCount, refresh };
}

// The list of open reminders: done, or later by an hour.
export function RemindersSheet({ items, onClose, onChanged, onOpenLoad }) {
  return (
    <>
      <motion.div className="fixed inset-0 z-[50] bg-black/25" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} aria-hidden="true" />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Reminders"
        data-sheet
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
        className="mat fixed inset-x-0 top-[16vh] z-[51] mx-auto w-[min(520px,calc(100vw-24px))] rounded-[28px] px-6 pb-5 pt-6 text-text"
        onKeyDown={(event) => event.key === 'Escape' && onClose()}
      >
        <CloseButton onClose={onClose} />
        <h2 className="text-[22px] font-bold tracking-[-0.04em]">Reminders</h2>
        {items.length === 0 ? (
          <p className="mt-3 text-[13px] text-text-muted">Nothing to follow up. Open a load and press R to set one.</p>
        ) : (
          <ul className="mt-3 space-y-1.5">
            {items.map((item) => {
              const late = new Date(item.due_at).getTime() <= Date.now();
              return (
                <li key={item.id} className="flex items-center gap-3 rounded-[16px] bg-white/[0.05] px-3.5 py-2.5 text-[13px]">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{item.note}</p>
                    <p className={`text-[11.5px] ${late ? 'text-hot' : 'text-text-muted'}`}>
                      {dueText(item.due_at)}
                      {item.load_number && (
                        <>
                          {' · '}
                          <button type="button" onClick={() => onOpenLoad(item.load_id)} className="underline-offset-2 hover:underline">
                            load {item.load_number}
                          </button>
                        </>
                      )}
                      {item.carrier_name && ` · ${item.carrier_name}`}
                    </p>
                  </div>
                  <button type="button" onClick={() => snoozeFollowUp(item.id, 60).then(onChanged).catch(() => {})} className="rounded-full px-2.5 py-1 text-xs font-semibold text-text-muted hover:bg-white/10 hover:text-text">
                    +1 hour
                  </button>
                  <button type="button" onClick={() => finishFollowUp(item.id).then(onChanged).catch(() => {})} className="rounded-full bg-white/[0.12] px-2.5 py-1 text-xs font-semibold hover:bg-white/20">
                    Done
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </motion.div>
    </>
  );
}
