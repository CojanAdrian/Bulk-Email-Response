import { useEffect, useState } from 'react';
import { getProvenCarriers } from '../../api/carrierMatches';
import { formatMoney } from '../../lib/formatMoney';
import { formatWeight, formatSchedRange } from '../../lib/loadText';

function Fact({ label, children, tone = '' }) {
  return (
    <div className="min-w-0">
      <dt className="caps">{label}</dt>
      <dd className={`mt-1 truncate text-[14px] font-semibold tabular-nums tracking-[-0.015em] ${tone || 'text-text'}`}>{children}</dd>
    </div>
  );
}

const money = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// Everything about the matched load you need to answer the carrier, so
// the reply can be written without opening the load: when, what, the
// money (target, max, what the customer pays, margin at their offer),
// who it is for and who has run it before.
function InquiryLoadFacts({ inquiry, offer = null }) {
  const [proven, setProven] = useState(null);
  const loadId = inquiry.matched_load_id;

  useEffect(() => {
    if (!loadId) return undefined;
    let ignore = false;
    Promise.resolve()
      .then(() => getProvenCarriers([loadId]))
      .then((data) => {
        if (!ignore) setProven((data && data[loadId]) || []);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [loadId]);

  if (!loadId) return null;
  const target = money(inquiry.matched_load_target_pay);
  const max = money(inquiry.matched_load_max_pay);
  const charge = money(inquiry.matched_load_total_charge);
  const theirs = money(offer);
  const marginAt = (pay) => (charge && pay ? charge - pay : null);
  const pickup = formatSchedRange(inquiry.matched_load_early_pu, inquiry.matched_load_late_pu);
  const delivery = formatSchedRange(inquiry.matched_load_early_del, inquiry.matched_load_late_del);
  const stops = Number(inquiry.matched_load_stops) || 0;

  return (
    <div className="mt-3 border-t border-white/[0.07] pt-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
        <Fact label="Pickup">{pickup || '—'}</Fact>
        <Fact label="Delivery">{delivery || '—'}</Fact>
        <Fact label="Equipment">{inquiry.matched_load_equipment || '—'}</Fact>
        <Fact label="Weight">{formatWeight(inquiry.matched_load_weight) || '—'}</Fact>
        <Fact label="Commodity">{inquiry.matched_load_commodity || '—'}</Fact>
        {stops > 0 && <Fact label="Stops">{stops}</Fact>}
        {inquiry.matched_load_temperature && <Fact label="Temp">{inquiry.matched_load_temperature}</Fact>}
      </dl>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-[14px] bg-white/[0.045] px-3 py-2.5 sm:grid-cols-3">
        <Fact label="Target">{target ? formatMoney(target) : '—'}</Fact>
        <Fact label="Max pay">{max ? formatMoney(max) : '—'}</Fact>
        <Fact label="Customer pays">{charge ? formatMoney(charge) : '—'}</Fact>
        {charge && target && (
          <Fact label="Margin at target" tone={marginAt(target) < 0 ? 'text-error' : 'text-success'}>
            {formatMoney(marginAt(target))}
          </Fact>
        )}
        {theirs && <Fact label="Their offer" tone={max && theirs > max ? 'text-hot' : ''}>{formatMoney(theirs)}</Fact>}
        {theirs && charge && (
          <Fact label="Margin at offer" tone={marginAt(theirs) < 0 ? 'text-error' : 'text-success'}>
            {formatMoney(marginAt(theirs))}
          </Fact>
        )}
      </dl>
      {theirs && max && theirs > max && <p className="mt-1.5 text-[12px] text-hot">Their offer is over your max pay.</p>}

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
        {inquiry.matched_load_customer && <Fact label="Customer">{inquiry.matched_load_customer}</Fact>}
        {inquiry.matched_load_salesperson && <Fact label="Sales">{inquiry.matched_load_salesperson}</Fact>}
      </dl>
      {inquiry.matched_load_hold_reason && <p className="mt-2 rounded-lg bg-hot/10 px-2.5 py-1.5 text-[12px] text-hot">On hold: {inquiry.matched_load_hold_reason}</p>}
      {inquiry.matched_load_comment && (
        <div className="mt-2.5">
          <p className="caps">Planning comment</p>
          <p className="mt-1 select-text whitespace-pre-wrap text-[12.5px] leading-normal text-text">{inquiry.matched_load_comment}</p>
        </div>
      )}
      {proven && proven.length > 0 && (
        <div className="mt-2.5">
          <p className="caps !text-gold">Ran this lane for you</p>
          <ul className="mt-1 flex flex-wrap gap-1.5 text-[12px]">
            {proven.slice(0, 6).map((regular) => (
              <li key={regular.carrierId} className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-text">
                {regular.starred ? '★ ' : ''}
                {regular.carrierName}
                <span className="text-text-muted">
                  {' '}
                  · {regular.runs}× · {formatMoney(regular.lastRate)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default InquiryLoadFacts;
