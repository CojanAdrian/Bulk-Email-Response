import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { listLoads } from '../api/loads';
import { listCarriers } from '../api/carriers';
import { listCustomers } from '../api/customers';
import { formatMoney } from '../lib/formatMoney';
import { useDirectoryCheck } from '../lib/carrierCheck';
import { CarrierBadge } from '../screens/inquiries/CarrierCheck';
import { askAnything, planLoadEdits } from '../api/assist';
import LoadEditPlan from './LoadEditPlan';
import Loading from '../ui/Loading';
import { useAiAvailable } from '../screens/inquiries/AiRead';

// Things to do, found by typing part of their name. `screen` commands run
// on the Loads board (it is opened first); the rest the shell runs.
export const COMMANDS = [
  { id: 'add-load', title: 'Add a load', keys: 'N', screen: true },
  { id: 'import', title: 'Import a McLeod CSV', keys: 'I', screen: true },
  { id: 'dat-export', title: 'DAT export', keys: 'D', screen: true },
  { id: 'all-rates', title: 'Hide or show the rate on every load', keys: 'H', screen: true },
  { id: 'focus', title: 'Focus mode on or off', keys: 'F', screen: true },
  { id: 'select', title: 'Select loads', keys: 'S', screen: true },
  { id: 'go:/loads', title: 'Go to Loads' },
  { id: 'go:/inquiries', title: 'Go to Inquiries' },
  { id: 'go:/carriers', title: 'Go to Carriers' },
  { id: 'go:/customers', title: 'Go to Customers' },
  { id: 'go:/stats', title: 'Go to Stats' },
  { id: 'report', title: 'Download this week’s report' },
  { id: 'reminders', title: 'Show my reminders' },
  { id: 'theme', title: 'Next colour theme' },
  { id: 'go:/settings/targets', title: 'Settings' },
];

function commandHits(query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return COMMANDS.filter((c) => c.title.toLowerCase().includes(q) || c.title.toLowerCase().split(' ').some((w) => w.startsWith(q)))
    .slice(0, 4)
    .map((c) => ({ kind: 'Do', key: `cmd-${c.id}`, command: c.id, title: c.title, meta: c.keys ? `Key ${c.keys}` : '', side: '' }));
}

const LIMIT = 6;

function score(text, query) {
  const haystack = String(text || '').toLowerCase();
  if (!query) return 1;
  if (haystack.startsWith(query)) return 3;
  if (haystack.includes(` ${query}`)) return 2;
  return haystack.includes(query) ? 1 : 0;
}

function search(data, query) {
  const q = query.trim().toLowerCase();
  const pick = (rows, text) =>
    rows
      .map((row) => ({ row, score: score(text(row), q) }))
      .filter((hit) => hit.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, LIMIT)
      .map((hit) => hit.row);
  const loads = pick(data.loads, (l) => `${l.load_number} ${l.origin_city} ${l.origin_state} ${l.dest_city} ${l.dest_state} ${l.customer || ''}`).map((l) => ({
    kind: 'Load',
    key: `load-${l.id}`,
    to: `/loads/${l.id}`,
    title: `${l.origin_city || '?'}, ${l.origin_state || ''} → ${l.dest_city || '?'}, ${l.dest_state || ''}`,
    meta: l.load_number,
    side: l.target_pay ? formatMoney(l.target_pay) : l.status,
  }));
  const carriers = pick(data.carriers, (c) => `${c.company_name} ${c.mc_number || ''} ${c.dispatcher_name || ''}`).map((c) => ({
    kind: 'Carrier',
    key: `carrier-${c.id}`,
    to: `/carriers/${c.id}`,
    title: c.company_name,
    meta: c.mc_number ? `MC ${c.mc_number}` : c.dispatcher_name || '',
    side: c.dispatcher_phone || '',
    mc: c.mc_number || null,
  }));
  const customers = pick(data.customers, (c) => c.name).map((c) => ({
    kind: 'Customer',
    key: `customer-${c.name}`,
    to: `/customers/${encodeURIComponent(c.name)}`,
    title: c.name,
    meta: `${c.loadCount} load${c.loadCount === 1 ? '' : 's'}`,
    side: '',
  }));
  return [...loads, ...carriers, ...customers];
}

// Pass / Partial / Fail next to a saved carrier, from Highway.
function HighwayBadge({ mc }) {
  const check = useDirectoryCheck(mc);
  return <CarrierBadge check={check} />;
}

// Ctrl K: one field over every load, carrier and customer. Arrows move,
// Enter opens.
// Requests that change something read as edits, so that row comes first.
const EDIT_WORDS = /^(change|set|add|remove|delete|clear|mark|update|hide|show|raise|lower|increase|decrease|put|make|drop|move|give|turn)\b/i;

function SearchPalette({ onClose, onGo, onCommand = () => {}, onNotify }) {
  const [query, setQuery] = useState('');
  const [data, setData] = useState({ loads: [], carriers: [], customers: [] });
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState(0);
  const input = useRef(null);
  const aiAvailable = useAiAvailable();
  const [answer, setAnswer] = useState(null); // { question, text } | { question, error } | { question, busy }

  useEffect(() => {
    let ignore = false;
    Promise.allSettled([listLoads(), listCarriers(), listCustomers()]).then(([loads, carriers, customers]) => {
      if (ignore) return;
      const value = (result) => (result.status === 'fulfilled' && Array.isArray(result.value) ? result.value : []);
      setData({ loads: value(loads), carriers: value(carriers), customers: value(customers) });
      setReady(true);
    });
    input.current?.focus();
    return () => {
      ignore = true;
    };
  }, []);

  const results = useMemo(() => {
    const found = [...commandHits(query), ...search(data, query)];
    const q = query.trim();
    if (aiAvailable && q.length > 3) {
      const askRow = { kind: 'Ask', key: 'ask', ask: q, title: `Ask AI: “${q}”`, meta: 'From your loads and carriers', side: '' };
      const editRow = { kind: 'AI edit', key: 'edit', edit: q, title: `Change loads: “${q}”`, meta: 'Preview first', side: '' };
      if (EDIT_WORDS.test(q)) found.unshift(editRow, askRow);
      else found.push(askRow, editRow);
    }
    return found;
  }, [data, query, aiAvailable]);

  function ask(question) {
    setAnswer({ question, busy: true });
    askAnything(question)
      .then((result) => setAnswer({ question, text: result.answer }))
      .catch((err) => setAnswer({ question, error: err.message || 'AI did not answer.' }));
  }

  function planEdit(instruction) {
    setAnswer({ question: instruction, busy: true });
    planLoadEdits(instruction)
      .then((plan) => setAnswer({ question: instruction, plan }))
      .catch((err) => setAnswer({ question: instruction, error: err.message || 'AI did not answer.' }));
  }

  function choose(result) {
    if (result.ask) ask(result.ask);
    else if (result.edit) planEdit(result.edit);
    else if (result.command) onCommand(result.command);
    else onGo(result.to);
  }
  useEffect(() => setSelected(0), [query]);

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelected((s) => Math.min(results.length - 1, s + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelected((s) => Math.max(0, s - 1));
    } else if (event.key === 'Enter' && results[selected]) {
      event.preventDefault();
      choose(results[selected]);
    }
  }

  return (
    <>
      <motion.div className="fixed inset-0 z-[50] bg-black/25" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} aria-hidden="true" />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        data-sheet
        initial={{ opacity: 0, scale: 0.92, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        className="mat fixed inset-x-0 top-[18vh] z-[51] mx-auto w-[min(660px,calc(100vw-24px))] overflow-hidden rounded-sheet text-text"
      >
        <input
          ref={input}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Search loads, carriers and customers"
          aria-controls="search-results"
          aria-activedescendant={results[selected] ? `search-${results[selected].key}` : undefined}
          placeholder={aiAvailable ? 'Find, ask, or change loads ("hide rates on FedEx loads")' : 'Find a load, carrier or customer, or do something'}
          spellCheck="false"
          className="block w-full !border-0 !bg-transparent px-[26px] py-[22px] text-2xl font-medium tracking-[-0.03em] !shadow-none outline-none"
        />
        {answer && (
          <div role="status" className="border-t border-white/[0.07] px-[26px] py-4 text-sm leading-relaxed">
            <p className="caps">{answer.question}</p>
            {answer.busy && <p className="mt-1.5 text-text-muted">Thinking…</p>}
            {answer.text && <p className="mt-1.5 select-text whitespace-pre-wrap text-text">{answer.text}</p>}
            {answer.plan && <LoadEditPlan plan={answer.plan} onNotify={onNotify} onDone={onClose} />}
            {answer.error && <p className="mt-1.5 text-error">{answer.error}</p>}
          </div>
        )}
        <ul id="search-results" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto border-t border-white/[0.07] p-2 [scrollbar-width:none]">
          {!ready && (
            <li className="px-4 py-3">
              <Loading />
            </li>
          )}
          {ready && results.length === 0 && <li className="px-4 py-3 text-sm text-text-muted">Nothing matches.</li>}
          {results.map((result, index) => (
            <li
              key={result.key}
              id={`search-${result.key}`}
              role="option"
              aria-selected={index === selected}
              onPointerEnter={() => setSelected(index)}
              onClick={() => choose(result)}
              className={`flex cursor-pointer items-center gap-3.5 rounded-card px-4 py-[11px] text-base font-medium tracking-[-0.015em] ${index === selected ? 'bg-accent text-black' : ''}`}
            >
              <span className={`w-[64px] shrink-0 text-2xs font-semibold uppercase tracking-[0.1em] ${index === selected ? 'text-black/50' : 'text-text-muted'}`}>{result.kind}</span>
              <span className="min-w-0 flex-1 truncate">{result.title}</span>
              {result.mc && <HighwayBadge mc={result.mc} />}
              <span className={`shrink-0 text-xs tabular-nums ${index === selected ? 'text-black/60' : 'text-text-muted'}`}>{[result.meta, result.side].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      </motion.div>
    </>
  );
}

export default SearchPalette;
