import { useState } from 'react';
import { applyLoadEdits } from '../api/assist';
import { bulkDeleteLoads, restoreLoads } from '../api/loads';
import { formatMoney } from '../lib/formatMoney';

const SHOWN = 8;

function show(key, value) {
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'include_rate') return value ? 'On' : 'Off';
  if (key === 'target_pay' || key === 'max_pay') return formatMoney(value);
  if (/_(pu|del)$/.test(key)) return String(value).slice(5, 16).replace('-', '/');
  return String(value);
}

// What AI would change, before anything changes. Apply makes it so, with
// Undo in the island; deleting loads needs its own second click.
function LoadEditPlan({ plan, onDone, onNotify }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [all, setAll] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { changes = [], deletes = [] } = plan;
  const shown = all ? changes : changes.slice(0, SHOWN);

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      let undoEdits = null;
      if (changes.length) {
        const result = await applyLoadEdits(changes.map((c) => ({ id: c.id, fields: Object.fromEntries(Object.entries(c.fields).map(([k, v]) => [k, v.to])) })));
        undoEdits = result.undo;
      }
      let undoDelete = null;
      if (deletes.length && confirmDelete) {
        const result = await bulkDeleteLoads(deletes.map((d) => d.id));
        undoDelete = result?.undo || null;
      }
      const parts = [changes.length && `${changes.length} changed`, undoDelete && `${deletes.length} deleted`].filter(Boolean);
      onNotify?.({
        tone: 'success',
        title: parts.join(' · ') || 'Nothing changed',
        detail: 'By AI',
        action:
          undoEdits?.length || undoDelete
            ? {
                label: 'Undo',
                onClick: () => {
                  if (undoEdits?.length) applyLoadEdits(undoEdits);
                  if (undoDelete) restoreLoads(undoDelete);
                },
              }
            : undefined,
      });
      onDone();
    } catch (err) {
      setError(err.message || 'Could not apply the changes.');
      setBusy(false);
    }
  }

  const nothing = !changes.length && !deletes.length;
  return (
    <div className="mt-2">
      {plan.summary && <p className="text-text">{plan.summary}</p>}
      {plan.unclear && <p className="mt-1 text-hot">{plan.unclear}</p>}
      {changes.length > 0 && (
        <ul className="mt-2.5 max-h-[34vh] space-y-1 overflow-y-auto [scrollbar-width:none]">
          {shown.map((change) => (
            <li key={change.id} className="flex flex-wrap items-baseline gap-x-2 rounded-xl bg-white/[0.04] px-3 py-2">
              <span className="font-semibold text-text">{change.load_number}</span>
              <span className="text-text-muted">{change.lane}</span>
              <span className="basis-full" />
              {Object.entries(change.fields).map(([key, diff]) => (
                <span key={key} className="mr-3 tabular-nums">
                  <span className="text-text-muted">{diff.label} </span>
                  <span className="text-text-muted line-through decoration-text/30">{show(key, diff.from)}</span>
                  <span className="px-1 text-text-muted">→</span>
                  <span className="font-semibold text-text">{show(key, diff.to)}</span>
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
      {changes.length > SHOWN && !all && (
        <button type="button" onClick={() => setAll(true)} className="mt-1.5 text-xs font-semibold text-text-muted hover:text-text">
          Show all {changes.length}
        </button>
      )}
      {deletes.length > 0 && (
        <label className="mt-2.5 flex items-center gap-2 rounded-xl bg-error-bg px-3 py-2 text-error">
          <input type="checkbox" checked={confirmDelete} onChange={(event) => setConfirmDelete(event.target.checked)} />
          Also delete {deletes.length} load{deletes.length === 1 ? '' : 's'}: {deletes.slice(0, 4).map((d) => d.load_number).join(', ')}
          {deletes.length > 4 ? '…' : ''}
        </label>
      )}
      {error && <p className="mt-2 text-error">{error}</p>}
      {!nothing && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={apply}
            disabled={busy || (!changes.length && !confirmDelete)}
            className="rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-accent-ink transition-opacity disabled:opacity-40"
          >
            {busy ? 'Applying…' : changes.length ? `Apply to ${changes.length} load${changes.length === 1 ? '' : 's'}` : 'Delete'}
          </button>
          <button type="button" onClick={onDone} className="rounded-full px-3 py-1.5 text-sm font-semibold text-text-muted hover:text-text">
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

export default LoadEditPlan;
