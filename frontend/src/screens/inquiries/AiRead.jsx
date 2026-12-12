import { useEffect, useState } from 'react';
import { getAiStatus, readInquiryWithAi } from '../../api/assist';
import { formatMoney } from '../../lib/formatMoney';
import { useSettings } from '../../shell/SettingsContext';

let statusOnce = null;
// Settings call this when AI is switched on or off, so the next look asks again.
export function forgetAiStatus() {
  statusOnce = null;
}
function aiStatus() {
  if (!statusOnce) {
    statusOnce = Promise.resolve()
      .then(() => getAiStatus())
      .catch(() => null);
  }
  return statusOnce;
}

export function useAiAvailable() {
  const [available, setAvailable] = useState(false);
  const { settings } = useSettings();
  const enabled = settings.ai?.enabled !== false;
  useEffect(() => {
    if (!enabled) {
      setAvailable(false);
      return undefined;
    }
    let ignore = false;
    aiStatus().then((status) => {
      // On or off comes from your settings here (they change at once); the server says whether AI is set up.
      if (!ignore) setAvailable(Boolean(status?.configured));
    });
    return () => {
      ignore = true;
    };
  }, [enabled]);
  return available;
}

export function aiFields(inquiry) {
  const has = ['ai_mc', 'ai_offer', 'ai_truck', 'ai_empty_at', 'ai_question', 'ai_draft', 'ai_load_id'].some((key) => inquiry[key] !== null && inquiry[key] !== undefined);
  if (!has) return null;
  return {
    loadId: inquiry.ai_load_id ?? null,
    mc: inquiry.ai_mc ?? null,
    offer: inquiry.ai_offer ?? null,
    truck: inquiry.ai_truck ?? null,
    emptyAt: inquiry.ai_empty_at ?? null,
    question: inquiry.ai_question ?? null,
    draft: inquiry.ai_draft ?? null,
  };
}

// What AI read in the carrier's email (their MC, offer, truck, when and
// where they are empty, what they ask), shown beside the normal match.
// The read only runs when you press the button: nothing goes to Google
// on its own.
function AiRead({ inquiry, read, onRead, onUseLoad, waiting }) {
  const available = useAiAvailable();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  function run() {
    setBusy(true);
    setError(null);
    readInquiryWithAi(inquiry.id)
      .then((updated) => onRead(updated))
      .catch((err) => setError(err.message || 'AI did not answer.'))
      .finally(() => setBusy(false));
  }

  if (!read && (!available || !waiting)) return null;
  const otherLoad = read?.loadId && inquiry.matched_load_id && Number(read.loadId) !== Number(inquiry.matched_load_id);
  const parts = read
    ? [
        read.mc && `MC ${read.mc}`,
        read.offer && `offers ${formatMoney(read.offer)}`,
        read.truck,
        read.emptyAt && `empty ${read.emptyAt}`,
      ].filter(Boolean)
    : [];

  return (
    <div className="mt-2.5 max-w-[92%] rounded-[14px] border border-white/[0.08] px-3 py-2 text-[12.5px]">
      <div className="flex items-center justify-between gap-3">
        <p className="caps">AI read</p>
        {available && waiting && (
          <button type="button" onClick={run} disabled={busy} className="rounded-full bg-white/[0.1] px-2.5 py-0.5 text-[11.5px] font-semibold text-text transition-colors hover:bg-white/20 disabled:opacity-50">
            {busy ? 'Reading…' : read ? 'Read again' : 'Read with AI'}
          </button>
        )}
      </div>
      {read ? (
        <>
          {parts.length > 0 && <p className="mt-1 text-text">{parts.join(' · ')}</p>}
          {read.question && <p className="mt-0.5 text-text-muted">Asks: {read.question}</p>}
          {!parts.length && !read.question && <p className="mt-1 text-text-muted">Nothing specific found in the email.</p>}
          {otherLoad && waiting && (
            <p className="mt-1 text-hot">
              AI thinks this is about a different load.{' '}
              <button type="button" onClick={() => onUseLoad(Number(read.loadId))} className="font-semibold underline underline-offset-2">
                Use that load
              </button>
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-text-muted">Pull out MC, offer, truck and the question, and draft a reply that answers it.</p>
      )}
      {error && <p className="mt-1 text-error">{error}</p>}
    </div>
  );
}

export default AiRead;
