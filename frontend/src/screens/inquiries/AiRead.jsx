import { useEffect, useState } from 'react';
import { getAiStatus, readInquiryWithAi } from '../../api/assist';
import { formatMoney } from '../../lib/formatMoney';
import { useSettings } from '../../shell/SettingsContext';
import { notInquiryLabel } from './inquiryText';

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
  const has = ['ai_mc', 'ai_offer', 'ai_truck', 'ai_empty_at', 'ai_question', 'ai_draft', 'ai_load_id', 'ai_kind'].some((key) => inquiry[key] !== null && inquiry[key] !== undefined);
  if (!has) return null;
  return {
    loadId: inquiry.ai_load_id ?? null,
    mc: inquiry.ai_mc ?? null,
    offer: inquiry.ai_offer ?? null,
    truck: inquiry.ai_truck ?? null,
    emptyAt: inquiry.ai_empty_at ?? null,
    question: inquiry.ai_question ?? null,
    draft: inquiry.ai_draft ?? null,
    kind: inquiry.ai_kind ?? null,
  };
}

function chipText(source) {
  if (source.key === 'mc') return `MC ${source.value}`;
  if (source.key === 'offer') return `offers ${formatMoney(source.value)}`;
  if (source.key === 'emptyAt') return `empty ${source.value}`;
  if (source.key === 'question') return `asks: ${source.value}`;
  return String(source.value);
}

// What AI read in the carrier's email (their MC, offer, truck, when and
// where they are empty, what they ask), shown beside the normal match.
// Each item is a chip in the colour of its mark in the email above (see
// SourceText); point at one and its mark lights up. One AI made up rather
// than found says "not in email". The read only runs when you press the
// button: nothing goes to Google on its own.
function AiRead({ inquiry, read, sources = [], active = null, onActive, onBusyChange, onRead, onUseLoad, onSetAside, waiting }) {
  const available = useAiAvailable();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  function run() {
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    readInquiryWithAi(inquiry.id)
      .then((updated) => onRead(updated))
      .catch((err) => setError(err.message || 'AI did not answer.'))
      .finally(() => {
        setBusy(false);
        onBusyChange?.(false);
      });
  }

  if (!read && (!available || !waiting)) return null;
  const otherLoad = read?.loadId && inquiry.matched_load_id && Number(read.loadId) !== Number(inquiry.matched_load_id);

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
      {read?.kind && read.kind !== 'inquiry' ? (
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-text">
          <span className="rounded-full bg-hot/15 px-2 py-0.5 text-[11px] font-semibold text-hot">{notInquiryLabel({ ai_kind: read.kind })}</span>
          <span className="text-text-muted">Not a carrier asking about a load.</span>
          {waiting && onSetAside && (
            <button type="button" onClick={onSetAside} className="ml-auto rounded-full bg-white/[0.1] px-2.5 py-0.5 text-[11.5px] font-semibold text-text transition-colors hover:bg-white/20">
              Set aside
            </button>
          )}
        </p>
      ) : read ? (
        <>
          {sources.length > 0 ? (
            <ul aria-label="What AI read" className="mt-1.5 flex flex-wrap gap-1.5">
              {sources.map((source, index) => {
                const on = active === source.key;
                return (
                  <li
                    key={source.key}
                    onPointerEnter={() => onActive?.(source.key)}
                    onPointerLeave={() => onActive?.(null)}
                    style={{ '--mark': source.colour, animationDelay: `${index * 60}ms`, boxShadow: on ? `0 0 0 1.5px rgb(${source.colour} / 0.9)` : undefined }}
                    className="flex max-w-full items-center gap-1.5 rounded-full bg-white/[0.06] py-[3px] pl-2 pr-2.5 text-text transition-shadow duration-200 motion-safe:animate-[pop-in_420ms_var(--spring)_both]"
                  >
                    <i aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: `rgb(${source.colour})`, boxShadow: `0 0 8px rgb(${source.colour} / 0.6)` }} />
                    <span className="truncate">{chipText(source)}</span>
                    {!source.where && <span className="shrink-0 rounded-full bg-hot/15 px-1.5 text-[10.5px] font-semibold text-hot">not in email</span>}
                    {source.where === 'subject' && <span className="shrink-0 text-[10.5px] text-text-muted">subject</span>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-text-muted">Nothing specific found in the email.</p>
          )}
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
        null
      )}
      {error && <p className="mt-1 text-error">{error}</p>}
    </div>
  );
}

export default AiRead;
