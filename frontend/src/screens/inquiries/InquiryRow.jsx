import { memo } from 'react';
import { motion } from 'framer-motion';
import RelativeTime from '../../components/RelativeTime';
import SelectionCircle from '../../components/SelectionCircle';
import { SHEET_SPRING } from '../../ui/Sheet';
import { detectMultiStop, multiStopTagVariant } from '../../lib/lookupMessage';
import { STATUS_LABELS, senderName, inquiryLoad, aiMatched, notInquiryLabel } from './inquiryText';
import { useCarrierCheck } from '../../lib/carrierCheck';
import { CarrierBadge } from './CarrierCheck';

const STATUS_TONE = {
  pending_review: 'bg-hot/15 text-hot',
  auto_sent: 'bg-success/15 text-success',
  sent: 'bg-success/15 text-success',
  rejected: 'bg-white/[0.08] text-text-muted',
  none: 'bg-white/[0.08] text-text-muted',
};

// One email on the Inquiries list. Waiting ones show how long they have
// waited; the rest show what happened to them.
// Waiting ones can be sent or rejected right here, without opening them.
function InquiryRow({ inquiry, showStatus, current, selecting, selected, busy = false, canSend = false, onOpen, onHover, onToggleSelect, onSend, onReject }) {
  const lane = inquiry.matched_load_origin_city && inquiry.matched_load_dest_city ? `${inquiry.matched_load_origin_city} → ${inquiry.matched_load_dest_city}` : null;
  const multiStop = detectMultiStop(inquiryLoad(inquiry));
  const stopTone = multiStopTagVariant(inquiryLoad(inquiry)) === 'error' ? 'bg-hot/15 text-hot' : 'pill-light';
  const waiting = inquiry.reply_status === 'pending_review';
  const check = useCarrierCheck(inquiry);
  // At most two tags, the ones that need you first. One colour per
  // meaning: orange needs a look, accent is AI, grey is information.
  const notInquiry = notInquiryLabel(inquiry);
  const tags = [
    inquiry.ref_mismatch && { label: 'Different load?', tone: 'bg-hot/15 text-hot' },
    multiStop && stopTone.includes('hot') && { label: multiStop, tone: stopTone },
    aiMatched(inquiry) && { label: 'AI match', tone: 'bg-accent/15 text-accent' },
    notInquiry && { label: notInquiry, tone: 'bg-white/[0.08] text-text-muted' },
    multiStop && !stopTone.includes('hot') && { label: multiStop, tone: 'bg-white/[0.08] text-text' },
  ]
    .filter(Boolean)
    .slice(0, 2);

  function activate() {
    if (selecting) onToggleSelect(inquiry.id);
    else onOpen(inquiry);
  }

  return (
    <li data-testid="inquiry-row" data-row-id={inquiry.id} onPointerEnter={() => onHover(inquiry)}>
      <motion.div
        layoutId={`inquiry-${inquiry.id}`}
        transition={SHEET_SPRING}
        role="button"
        tabIndex={0}
        aria-label={`Open inquiry from ${inquiry.from_address}: ${inquiry.subject || 'no subject'}`}
        onClick={activate}
        onKeyDown={(event) => {
          if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            activate();
          }
        }}
        className={`relative grid cursor-pointer grid-cols-[auto_1fr_auto] items-start gap-x-3 rounded-panel px-[18px] py-[13px] outline-none transition-colors duration-200 hover:bg-white/[0.065] focus-visible:bg-white/[0.065] ${
          current || selected ? 'bg-white/[0.065]' : ''
        }`}
      >
        {waiting && <span aria-hidden="true" className="absolute bottom-4 left-1.5 top-4 w-0.5 rounded-full bg-hot shadow-[0_0_12px_rgb(var(--color-hot))]" />}
        <span className="flex pt-0.5" onClick={(event) => event.stopPropagation()}>
          {selecting && <SelectionCircle selected={selected} onToggle={() => onToggleSelect(inquiry.id)} ariaLabel={`Select inquiry from ${inquiry.from_address}`} />}
        </span>
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-2">
            <span className="truncate text-base font-semibold tracking-[-0.02em] text-text">{senderName(inquiry.from_address)}</span>
            <CarrierBadge check={check} />
          </p>
          <p className="mt-0.5 truncate text-sm text-text-muted">{inquiry.subject || 'No subject'}</p>
          <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-text-muted">
            {inquiry.matched_load_id ? (
              <span className="truncate">
                <span className="text-text">{inquiry.matched_load_load_number}</span>
                {lane && <span> · {lane}</span>}
              </span>
            ) : notInquiryLabel(inquiry) ? null : (
              <span className="text-hot">No load matched</span>
            )}
            {tags.map((tag) => (
              <span key={tag.label} className={`rounded-full px-2 py-px font-semibold ${tag.tone}`}>
                {tag.label}
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5 text-right">
          <RelativeTime value={inquiry.received_at} className="text-xs font-medium" />
          {showStatus && <span className={`rounded-full px-2 py-px text-2xs font-semibold ${STATUS_TONE[inquiry.reply_status] || STATUS_TONE.none}`}>{STATUS_LABELS[inquiry.reply_status] || inquiry.reply_status}</span>}
          {waiting && !selecting && onSend && (
            <span className="mt-1 flex gap-1.5" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
              <button
                type="button"
                onClick={() => onReject(inquiry)}
                disabled={busy}
                aria-label={`Reject the inquiry from ${senderName(inquiry.from_address)}`}
                className="rounded-full px-2.5 py-1 text-xs font-semibold text-text-muted transition-colors hover:bg-error-bg hover:text-error disabled:opacity-50"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => onSend(inquiry)}
                disabled={busy || !canSend}
                title={canSend ? 'Send the reply written from the load' : 'No reply written yet. Open it to write one.'}
                aria-label={`Send the reply to ${senderName(inquiry.from_address)}`}
                className="rounded-full pill-light px-3 py-1 text-xs font-bold transition-[transform,opacity] hover:scale-[1.04] disabled:opacity-40 disabled:hover:scale-100"
              >
                {busy ? 'Sending…' : 'Send'}
              </button>
            </span>
          )}
        </div>
      </motion.div>
    </li>
  );
}

export default memo(InquiryRow);
