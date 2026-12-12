import { useState } from 'react';
import { addFollowUp } from '../api/assist';

const QUICK = [
  { label: '15 min', minutes: 15 },
  { label: '1 hour', minutes: 60 },
  { label: '3 hours', minutes: 180 },
  { label: 'Tomorrow 9am', tomorrowAt: 9 },
];

function at(choice) {
  const date = new Date();
  if (choice.tomorrowAt !== undefined) {
    date.setDate(date.getDate() + 1);
    date.setHours(choice.tomorrowAt, 0, 0, 0);
  } else date.setMinutes(date.getMinutes() + choice.minutes);
  return date;
}


// "Remind me": a short note and when, for a load or a carrier. The app
// nudges you at that time.
function FollowUpForm({ loadId = null, carrierId = null, defaultNote = '', onDone, onCancel }) {
  const [note, setNote] = useState(defaultNote);
  const [choice, setChoice] = useState(QUICK[1]);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  function submit(event) {
    event.preventDefault();
    const due = custom ? new Date(custom) : at(choice);
    if (Number.isNaN(due.getTime())) {
      setError('Pick a time.');
      return;
    }
    if (!note.trim()) {
      setError('Write what to follow up on.');
      return;
    }
    setBusy(true);
    setError(null);
    addFollowUp({ note: note.trim(), dueAt: due.toISOString(), loadId, carrierId })
      .then(() => onDone?.(due))
      .catch((err) => setError(err.message || 'Could not save the reminder.'))
      .finally(() => setBusy(false));
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-[18px] bg-white/[0.055] p-3.5" aria-label="Remind me">
      <label className="caps" htmlFor="followup-note">
        Remind me
      </label>
      <input
        id="followup-note"
        autoFocus
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Call the carrier back, check the rate…"
        className="mt-1.5 w-full rounded-xl border px-3 py-2 text-[13px] text-text"
      />
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {QUICK.map((item) => (
          <button
            key={item.label}
            type="button"
            aria-pressed={!custom && choice === item}
            onClick={() => {
              setChoice(item);
              setCustom('');
            }}
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${!custom && choice === item ? 'bg-white/[0.16] text-text' : 'text-text-muted hover:text-text'}`}
          >
            {item.label}
          </button>
        ))}
        <input type="datetime-local" aria-label="Pick a time" value={custom} onChange={(event) => setCustom(event.target.value)} className="rounded-full border px-2 py-0.5 text-xs text-text" />
      </div>
      {error && <p className="mt-2 text-xs text-error">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={busy} className="rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-ink disabled:opacity-50">
          {busy ? 'Saving…' : 'Save reminder'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-text">
          Cancel
        </button>
      </div>
    </form>
  );
}

export default FollowUpForm;
