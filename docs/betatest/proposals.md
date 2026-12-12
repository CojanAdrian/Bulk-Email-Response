# /betatest proposals, 2026-12-12

Built from the audit (`docs/betatest/audit.md`). Every item has a number, so
you can answer "yes to 1–12, no to 17", and so on.

**Part A** is included unless you say no. It is the "built properly" base.
**Parts B to D** are for you to pick from.

---

## A. The base: included unless you say no

These come straight out of the audit and are what make the beta reliable.

1. **A Gmail checker that never loses an email.**
   - It pages through every new email.
   - It never leaves a gap between checks.
   - Only one check runs at a time.
   - It runs in shadow mode first, logging what it would do, so we can
     compare before it takes over.
2. **No email is ever sent twice.**
   - Every send is claimed before it goes out.
   - Every send is recorded even if a later step fails.
   - A double click is harmless.
3. **Trucks on DAT replies come back as inquiries** about the right load
   (audit 1.1).
4. **The screen never goes stale.** After any connection drop it re-syncs by
   itself, and a small dot shows "live" or "reconnecting".
5. **Visible health.** A quiet line shows "Gmail checked 20 s ago". If Gmail
   hasn't been checked in 5 minutes, you see a clear warning, never a silent
   blank.
6. **Fast start.**
   - The shell appears first, and each screen loads when you open it.
   - The map loads in the background.
   - Target: usable in under 1.5 s on a normal connection.
7. **Updates touch only what changed.** Editing one load updates that load
   everywhere. Nothing re-downloads the whole board.
8. **Carrier matching done in one pass** instead of 220 trips in a row, with
   cached coordinates.
9. **Clean data on import.**
   - Weights, times, cities and money are stored and shown properly:
     "35,000 lbs", not "35000.0 LB".
   - Odd values from McLeod get flagged rather than shown raw.
10. **All-or-nothing changes.** Deleting a load and its history, or moving
    it back to Active, either fully happens or doesn't happen.
11. **Development safety.** A local copy of the app can never email a real
    carrier unless you switch sending on explicitly.
12. **Keyboard first, everywhere.**
    - Every action has a shortcut.
    - Ctrl K reaches everything.
    - Focus is always visible, and reduced motion is respected.

---

## B. Design and experience: pick

The bar you set: stunning and Awwwards-level, but calm and never crowded.

13. **A real working board.**
    - About 14–18 loads visible at once instead of 5.
    - One clean line per load: lane, date, equipment, rate, and a gold mark
      for proven lanes.
    - Opening a load slides its detail in beside the list, not over it, so
      you never lose your place.
14. **The map as a tool, not decoration.**
    - It shows only the lanes you're looking at: the open load, the search
      results, or today's proven lanes. No more tangle of 220 lines.
    - Hover a lane to highlight its row, and the other way round.
    - Panels never cover the part of the map in use.
15. **One obvious next action per screen**, with secondary actions tucked
    into a simple "more" menu. For a load, the main button changes with its
    state, for example Find trucks → Book → Mark covered.
16. **A focus mode.** One key hides the map and widgets and leaves only the
    list, for heavy working sessions.
17. **A new signature look**, picked from 2–3 clickable mockups.
    - Same dark base, gold and orange meanings and map.
    - Bolder typography, smoother motion, and one standout moment per
      screen: for example, a new inquiry arriving, or a load being booked.
18. **Helpful empty and error states.** Every empty screen says what to do
    first, in one sentence and one button.
19. **Phone and tablet layout**, so you can check inquiries and book from
    your phone.

---

## C. New features: pick

20. **Today view.** One screen that opens first and shows what needs you now:
    - inquiries waiting longest,
    - loads picking up soon with no carrier,
    - carriers who replied.

    Each one is one click to act on.
21. **Rate memory.** On every load, see what you paid on that lane before
    (from your own bookings), with high, low and last.
22. **Follow-ups.** Mark "call back at 3pm" on a carrier or load and get a
    nudge at that time.
23. **Load history timeline.** Every load shows what happened to it, when, and
    who did it: imported, emailed, offered, booked.
24. **Undo.** Deletes and status changes can be undone for a few seconds.
25. **Saved views.** Save board filters such as "Reefer out of CA this week"
    and jump to them with a key.
26. **Bulk actions that are safe.** Pick many loads, preview what will happen,
    confirm, then see per-load results.
27. **Weekly report.** A one-page summary of loads booked, GP, best lanes and
    best carriers, which you can download or email.

---

## D. AI features: pick (each one needs a Claude API key on Railway)

Every AI feature only suggests. Nothing is sent or changed without your click.

**Cost estimates** assume 300 carrier emails a day on 22 working days
(6,600 a month), using Claude Opus 5.5. Opus 5.5 costs $4 per million input
tokens and $20 per million output tokens. A cheaper model, Claude Haiku 5.5,
costs $0.10 and $0.50, about 40× less, and could handle the simpler jobs
below. Which model to use is your call.

28. **Smart inquiry reading.**
    - AI reads each carrier email and pulls out which load they mean, their
      MC, their truck, where it's empty and when, and their rate if they
      gave one.
    - This fixes the cases the current matcher gets wrong, such as "the
      Fontana load", a typo in the load number, or a city only.
    - Shown as "AI matched" next to the normal match, never overriding it
      silently.
    - About **$100–150/month** on Opus 5.5, or **$3–5** on Haiku 5.5.
29. **Reply drafts that answer the actual question.** If a carrier asks "can
    you do $2,800?" or "is it drop and hook?", the draft answers that using
    the load's details and your rules, instead of always sending the
    standard PU/DEL/rate text. About **$60–100/month** on Opus 5.5.
30. **Morning brief.** A short summary at the top of Today:
    - what's urgent,
    - which loads are at risk of not being covered,
    - which carriers to chase.

    About **$2–5/month**.
31. **Rate check.** It flags a rate that looks wrong for the lane compared
    with your own history, for example a typo of $280 instead of $2,800.
    No AI cost: this is plain maths on your data.
32. **Ask anything.** Type a question in Ctrl K, such as "which carriers ran
    Texas to Georgia reefer last month?", and get an answer from your own
    data. Cost depends on use, about **$10–30/month**.

---

## Your picks (2026-12-12)

- **In:** all of A (1–12), B (13–19), C (20–27), and 28, 29 and 32.
- **Out:** 30 (morning brief) and 31 (rate check).

**AI runs on Google Gemini** (free tier), not Claude.

- The AI calls go through one small module in `betatest/server`, so the
  provider can change later without touching the screens.
- Free-tier limits and Google's free-tier data terms apply. Carrier emails
  will be sent to Google.
- If Gemini is down or over its limit, the app works exactly as without AI:
  the normal matcher and the standard reply text.

### Added by the user

- **Quick actions and shortcuts for what is used most:**
  - deleting loads (one or many),
  - hiding all rates at once,
  - creating the DAT export.

  Each one is one key and always one click away, never buried in a menu.
- **An inquiry or quote reply opens with the full load beside it** (on the
  right), showing:
  - lane, dates and times,
  - equipment, weight, commodity, stops,
  - **target pay** and **max pay**,
  - **what the customer pays** (McLeod "Total Charge") and the margin each
    offer would leave,
  - customer and salesperson,
  - planning comment,
  - proven carriers on the lane.
- **Freedom to start over on the look.** The beta need not keep Nightline's
  layout. Anything more beautiful, more striking, easier to read and simpler
  to use is welcome. It must be grounded in research on what makes a
  professional app (see `docs/betatest/design-principles.md`).

### Found while checking the data

The McLeod CSV carries **Max Pay**, **Total Charge**, **Distance**,
**Salesperson** and **Hold Reason**, but today's import keeps only Target
Pay. The beta's importer keeps all of them in a new `beta_load_details`
table keyed by load (existing tables untouched). Loads imported by the old
app show those fields as "not imported" until re-imported in the beta.

## Decisions needed from you

- Which of **13–32** you want: everything in A is in unless you say no.
- If any of 28–32: you'll need to add a Claude API key in Railway's
  settings. I'll give you the steps when we get there.
- Then the mockups (step 3 of the plan).
