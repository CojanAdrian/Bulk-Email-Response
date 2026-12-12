# /betatest design principles

What "professional" means for this app, from research on how the best work
tools are built, applied to a freight brokerage. Every mockup and every
screen of the beta is checked against this list.

## What the research says

Sources are at the end.

1. **A work tool is judged by the decisions it speeds up, not by how much it
   shows.** Good dashboards start from the decision each screen supports, and
   every element must earn its place by helping that decision. One shared,
   do-everything screen gets crowded.
2. **Tables are the core of operational software.** NN/g names four jobs a
   data table must support:
   - find records that fit some criteria,
   - compare them,
   - view or edit one record,
   - act on records, singly or in bulk.

   Column order follows importance to the user, with related columns side by
   side.
3. **Density is good when hierarchy is clear.** Stripe and Linear show lots
   of data and still feel calm, through:
   - consistent spacing,
   - muted colour,
   - progressive disclosure (detail on demand).

   Not every element carries equal weight: navigation recedes, and the task
   stays in focus.
4. **Emphasise by de-emphasising** (Refactoring UI).
   - Three levels: primary (the value you act on), secondary (context), and
     tertiary (labels, timestamps, metadata).
   - Use weight and colour, not just size.
   - Labels go quiet so the data stands out.
5. **Keyboard first for power users.**
   - Every action has a shortcut, with mnemonic keys.
   - A command palette (Ctrl K) is the main navigation for experts.
6. **Speed is a feature.** Optimistic updates, local data and small updates
   make an app feel instant. Waiting on the network for every click feels
   cheap.
7. **Don't animate data for no reason.** Constant refresh and motion add
   strain. Live data should update quietly, and motion is reserved for
   changes of state you need to notice.
8. **Clear feedback on consequential actions.** Operational users move fast,
   and their actions have real consequences: emails go to carriers, loads get
   deleted. Show the result of every action, and prefer undo to "are you
   sure?".
9. **Fewer clicks for daily tasks** is the main thing brokers say separates a
   good TMS from a legacy one ("3 clicks vs 100").

## The principles for BulkPosting

### 1. One screen, one decision

| Screen | The decision it supports |
|---|---|
| **Today** | "What needs me right now?" |
| **Loads** | "Which load do I work next, and what do I do with it?" |
| **Inquiry** | "What do I answer this carrier, and at what rate?" |
| **Carriers** | "Who can run this lane?" |
| **Stats** | "How am I doing this week?" |

Anything that does not help that screen's decision moves out of it.

### 2. The board is a real table, and the star of the app

- **Rows:** about 14–18 visible at 1440×900. Each row is one line: load #,
  lane, pickup, equipment, rate, margin, and marks.
- **Column order follows how you work:**
  1. lane,
  2. pickup date and time,
  3. equipment,
  4. rate,
  5. customer and load #.
- **Numbers** are right-aligned with tabular figures, so money lines up.
- **Reading a row:** hover shows the row's quick actions, and selecting
  highlights its lane on the map.
- **Filters are chips above the table.** The active ones are always visible,
  and one click clears them.

### 3. Detail beside the list, never on top of it

Opening a load or inquiry opens a panel on the right. The list stays visible
and keyboard-navigable (↑ ↓ to move, the panel follows). You never lose your
place.

### 4. The inquiry workspace

A carrier reply opens a two-column workspace:

**Left:** their email and your draft reply, with Send as the one primary
button.

**Right:** everything about the load.
- **Lane:** pickup and delivery with dates and times, distance, stops.
- **Freight:** equipment, weight, commodity, temperature.
- **Money**, the strongest block on the panel:
  - customer pays (Total Charge),
  - target pay,
  - max pay,
  - live margin for any rate you type ("at $2,400 you keep $480, 17%").
- **Customer and salesperson.**
- **Planning comment.**
- **Proven carriers** on this lane.
- **This carrier:** MC, Highway result, and past loads with you.

### 5. Three levels of emphasis, everywhere

- **Primary:** off-white, semibold. The thing you act on: lane, rate, the
  main button.
- **Secondary:** grey, regular. Context: dates, equipment, customer.
- **Tertiary:** dim, small caps or small. Labels, IDs, timestamps.

Only one primary button per panel. Everything else is quiet.

### 6. Colour means something, or it isn't there

- **Base:** black and greys, off-white text.
- **Gold:** proven lane only.
- **Orange:** inquiry or needs a reply only.
- **Green and red:** only for money gained or at risk (margin), and for
  status health (live or broken). Never decoration.

### 7. Keyboard first, mouse friendly

- Every action has a key, shown next to the button and in Ctrl K.
- The three daily actions are one key each and always visible in the
  board's toolbar:

| Key | Action | Notes |
|---|---|---|
| `Del` | Delete the selected load(s) | 5 seconds to undo |
| `H` | Hide or show all rates | One toggle for every load |
| `E` | Create the DAT export | |

- Navigation:
  - `G` then `L` / `I` / `C` / `T`: go to Loads, Inquiries, Carriers, Today,
  - `/`: search,
  - `J` / `K` or ↑ ↓: move through the list,
  - `Enter`: open,
  - `Esc`: close.

### 8. Instant by default

- Changes show immediately and save in the background. If saving fails, the
  change rolls back with a clear message.
- Lists update one row at a time from live events.
- Screens load when opened, and the map loads after the board.

### 9. Calm live updates, one signature moment

- New data slides in quietly. No blinking, no counters spinning.
- Motion is 150–250 ms, ease-out, and only for:
  - opening and closing panels,
  - rows arriving or leaving,
  - state changes.
- One signature moment per screen, done perfectly: for example, the new
  inquiry arriving, or a load flying from Active to Booked.
- Reduced motion turns every animation into a simple fade.

### 10. Typography and space

- **One typeface family** (Inter, which is already loaded), plus tabular
  figures for numbers.
- **A strict type scale:** 12, 13, 14, 16, 20, 28 and 40 px. Nothing in
  between.
- **A 4 px spacing grid.** Row height 36–40 px. Panels breathe with 20–24 px
  padding.
- **Contrast** meets WCAG AA for all text, including the quiet labels (the
  current app's grey-on-black labels fail this).

### 11. Every state is designed

Each screen has a designed version of each of these:
- loading (a skeleton in the final layout, not a spinner),
- empty (one sentence, one button),
- error (what happened and what to do),
- offline (a reconnecting dot, data marked as possibly stale).

### 12. Undo over confirm

- Delete, status changes and bulk actions run at once, with an Undo toast for
  5 seconds.
- Only sending email asks first, because email can't be unsent.

## Sources

- Linear: [behind the latest design refresh](https://linear.app/now/behind-the-latest-design-refresh), [keyboard-first features](https://linear.app/features/level-up), [why Linear feels fast](https://dev.to/0xgosu/why-linear-feels-fast-local-data-small-updates-and-product-discipline-1m53), [Linear design breakdown](https://www.925studios.co/blog/linear-design-breakdown-saas-ui-2026)
- Tables: [NN/g, data tables](https://nngroup.com/articles/data-tables), [designing better tables for enterprise applications](https://uxdesign.cc/designing-better-tables-for-enterprise-applications-f9ef545e9fbd)
- Dashboards: [Smashing, UX strategies for real-time dashboards](https://smashingmagazine.com/2025/09/ux-strategies-real-time-dashboards/), [TechTarget, dashboard design principles](https://www.techtarget.com/data-technologies/tip/10-dashboard-design-principles-and-best-practices), [Domo, dashboard best practices 2026](https://www.domo.com/learn/article/dashboard-design-examples-best-practices), [designing for information density](https://uxdesign.cc/designing-for-information-density-69775165a18e)
- Hierarchy: [Refactoring UI, 7 practical tips](https://medium.com/refactoring-ui/7-practical-tips-for-cheating-at-design-40c736799886)
- Freight software: [Turvo, 3 clicks vs 100](https://turvo.com/articles/3-clicks-vs-100-how-modern-tms-ux-changes-broker-productivity/), [Redwood, 5 UX features your next TMS needs](https://www.redwoodlogistics.com/insights/5-ux-features-your-next-tms-needs), [Southleft, Cura Freight](https://southleft.com/projects/cura-freight/)
- Gemini free tier: [Gemini API terms](https://ai.google.dev/gemini-api/terms)
