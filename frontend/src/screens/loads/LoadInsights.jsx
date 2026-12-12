import { useEffect, useState } from 'react';
import { getLoadInsights } from '../../api/loads';
import { formatMoney } from '../../lib/formatMoney';

const KIND_WORDS = {
  created: 'Added',
  imported: 'Imported',
  edited: 'Edited',
  restored: 'Restored',
  replied: 'Replied to',
  offered: 'Emailed carriers',
  'follow-up': 'Reminder set',
  'status:booked': 'Booked',
  'status:covered': 'Covered',
  'status:active': 'Back to active',
};

function when(at) {
  if (!at) return '';
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return sameDay ? time : `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

// What was paid on this lane before (from your own bookings), and what
// happened to this load, newest first.
function LoadInsights({ loadId, version }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let ignore = false;
    setFailed(false);
    Promise.resolve()
      .then(() => getLoadInsights(loadId))
      .then((result) => {
        if (!ignore) setData(result);
      })
      .catch(() => {
        if (!ignore) setFailed(true);
      });
    return () => {
      ignore = true;
    };
  }, [loadId, version]);

  if (failed) return <p className="mt-4 text-[12.5px] text-text-muted">Rate memory and history could not load.</p>;
  if (!data) return null;
  const { rateMemory, events } = data;
  const shown = showAll ? events : events.slice(0, 4);

  return (
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      <div>
        <p className="caps">Paid on this lane before</p>
        {rateMemory ? (
          <>
            <p className="mt-1.5 text-[17px] font-semibold tabular-nums tracking-[-0.02em] text-text">
              {formatMoney(rateMemory.last)}
              <span className="ml-2 text-[12px] font-normal tracking-normal text-text-muted">last, {rateMemory.lastDay}</span>
            </p>
            <p className="mt-1 text-[12.5px] tabular-nums text-text-muted">
              {formatMoney(rateMemory.low)} – {formatMoney(rateMemory.high)} over {rateMemory.runs} run{rateMemory.runs === 1 ? '' : 's'}
              {rateMemory.scope === 'states' ? ' (same states)' : ''}
              {rateMemory.lastCarrier ? ` · last ${rateMemory.lastCarrier}` : ''}
            </p>
          </>
        ) : (
          <p className="mt-1.5 text-[12.5px] text-text-muted">Nothing booked on this lane yet.</p>
        )}
      </div>
      <div>
        <p className="caps">History</p>
        {events.length === 0 ? (
          <p className="mt-1.5 text-[12.5px] text-text-muted">Nothing recorded yet.</p>
        ) : (
          <ol className="mt-1.5 space-y-1 text-[12.5px]">
            {shown.map((event, index) => (
              <li key={`${event.at}-${index}`} className="flex gap-2">
                <span className="w-[86px] shrink-0 tabular-nums text-text-muted">{when(event.at)}</span>
                <span className="min-w-0 truncate text-text">
                  {KIND_WORDS[event.kind] || event.kind}
                  {event.detail && event.kind !== 'status:booked' && event.kind !== 'status:covered' && event.kind !== 'status:active' && (
                    <span className="text-text-muted"> · {event.detail}</span>
                  )}
                </span>
              </li>
            ))}
            {events.length > 4 && (
              <li>
                <button type="button" onClick={() => setShowAll((v) => !v)} className="text-text-muted underline-offset-2 hover:text-text hover:underline">
                  {showAll ? 'Show less' : `Show all ${events.length}`}
                </button>
              </li>
            )}
          </ol>
        )}
      </div>
    </div>
  );
}

export default LoadInsights;
