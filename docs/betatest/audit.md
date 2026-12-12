# Audit of the current BulkPosting (Nightline), 2026-12-12

Read-only study of today's app, to make sure `/betatest` gets every one of
these right from day one. Nothing in the current app was changed.

**How it was studied:**

- Read the server code: routes, the Gmail poller, matching, sending.
- Ran both test suites. Backend 598/598 pass and frontend 748/748 pass, so the
  bugs below are ones the tests do not cover.
- Ran the app locally on a copy of the database, with the Gmail poller
  switched off so nothing could email real carriers, and walked every screen
  at 1440×900.
- Checked the production build.

Ranked worst first. Each item says what goes wrong for you, then where.

---

## 1. Bugs that lose work or email the wrong people

### 1.1 Carriers' replies to Trucks on DAT emails are thrown away

**What goes wrong:**

- Trucks on DAT emails a load to carriers, and their replies should turn into
  inquiries about that load. But a reply's subject always starts with "Re:",
  and a later change ("Re:" emails are never inquiries) drops every "Re:"
  email before the "is this a reply to my DAT email?" check ever runs.
- Result: every carrier who answers a Trucks on DAT email silently never
  reaches the Inquiries queue.
- The same rule also moves any such reply that was already waiting to
  "rejected".

**Where:**

- `emailPoller.js`: the `isReplySubject` skip comes before the `offerLoad`
  check.
- `setAsideNonInquiries`.
- Introduced by commit 849e9f7, which broke 695da99.

### 1.2 Emails that arrive while the app is checking Gmail can be missed for good

**What goes wrong:**

- Each check asks Gmail for "mail after the last check", then sets "last
  check" to the moment it *finished*.
- An email that lands during the check, after Gmail was asked but before it
  finished, is older than the new "last check", so it is never fetched.
- Separately: each check takes at most 50 emails and never asks for the rest.
  After any outage (a redeploy, a Railway restart, a busy morning), everything
  past 50 is skipped forever. The code only logs a warning.

**Where:** `emailPoller.js` `pollAccount` (the `last_polled_at = NOW()` at the
end) and `gmailClient.js` `listNewMessageIds` (`maxResults: 50`, no paging).

### 1.3 A carrier can get the same reply twice

**What goes wrong:**

- **Overlapping checks:** a Gmail check starts every 30 seconds whether or
  not the previous one has finished. If a check runs long, two run at once,
  and with auto-send on, both send the auto-reply before either records it.
- **Double clicks:** pressing Send twice (or Send in two tabs) sends twice.
  The app checks "still waiting?" first, sends second, and only marks it sent
  after Gmail answers. Nothing claims the inquiry in between.

**Where:** `server.js` `setInterval` (no overlap guard) and `inquiries.js`
`sendOneInquiry` (check, then send, then update, with no claim step).

### 1.4 Trucks on DAT can report "failed" for emails that actually went out

**What goes wrong:** the email is sent first. If saving the list of who got
it fails afterwards, every carrier is reported as "Could not send", and
nothing remembers they were emailed. Sending again emails them all a second
time.

**Where:** `offers.js` POST: the `sendReply`, then the inserts, inside one
`try` block.

### 1.5 The screen goes stale after any connection drop, with no sign of it

**What goes wrong:**

- Live updates come over a socket that reconnects on its own, but after
  reconnecting nothing re-fetches what changed while it was down.
- After the laptop sleeps, Wi-Fi blips or Railway redeploys, the board and
  the inquiry queue keep showing old data until you reload the page.
- New inquiries that arrived meanwhile do not appear.

**Where:** `liveSocket.js` `onopen` (no resync event).

### 1.6 When an admin edits someone's load, the owner's screen does not update

**What goes wrong:** the live update goes to the admin, not to the person who
owns the load.

**Where:** `loads.js` PATCH and DELETE emit to `req.session.userId`.

### 1.7 Half-finished changes can be left behind

**What goes wrong:**

- Deleting a load first deletes its carrier history, then the load.
- Moving a load back to Active does the same.
- If the second step fails, the history is gone and the load remains. None of
  these steps are wrapped together.

**Where:** `loads.js` DELETE, PATCH, and bulk delete.

---

## 2. Slow spots

### 2.1 The whole app downloads as one 648 KB file before anything shows

Every screen, the map and all the motion code arrive in a single bundle
(about 200 KB compressed). The build itself warns about it. Opening the app
waits for all of it, including screens you are not on.

### 2.2 Any change to one load re-downloads every load

**What happens:**

- Editing one load's rate makes every open tab re-fetch the full list of
  loads.
- If that changes which loads exist (an import, a delete), it also re-runs
  carrier matching and proven lanes for all of them.
- With 220+ active loads and several imports a day, this is most of the
  traffic.

**Where:** `useBoard.js`, where `load:changed` triggers a full `listLoads()`.

### 2.3 Carrier matching makes one database trip (or one Google call) per load, one after another

**What happens:**

- Counting matches for the board looks up each load's coordinates in turn: a
  database query each time, plus a paid Google geocoding call for any city
  not seen before.
- 220 loads means 220+ trips in a row on every board refresh that changes the
  set of loads.

**Where:** `carrierMatches.js` `/bulk` (`resolveQueryLane` inside a `for`
loop).

### 2.4 The same waiting-inquiry list is fetched three times

**What happens:**

- The board, the Inquiries tab badge and the "waiting too long" timer each
  fetch the full queue on their own.
- Every new or updated inquiry makes two of them fetch it again.
- The timer also re-fetches it every minute.

**Where:** `useBoard.js`, `usePendingReviewCount.js`, `AppShell.jsx`
`useWaitingTooLong`.

### 2.5 No list is paged

Loads, inquiries, carriers and customers always come back whole, and every
row on screen is real DOM. It is fine at today's size, but it gets slower
every month, since booked and covered loads are never archived.

---

## 3. Design, feel and ease of use

These come from walking every screen at 1440×900.

### 3.1 The main screen shows only 5 loads at a time

**What you see:**

- The load board is a narrow card on the left. Over a third of it is the big
  "223 loads to cover" header and its controls.
- Each load takes two lines with lots of padding.
- The rest of the window is a small map and empty black space.
- For a brokerage's main working list, you scroll far too much, and comparing
  loads at a glance is hard.

### 3.2 The map is decoration more than a tool

**What you see:**

- With 220 loads, all lanes are drawn at once as a tangle of white lines. You
  cannot tell one lane from another.
- The map sits small in the middle, with large empty margins.
- When a load is opened, the Today widget covers the map's destination label
  ("PORT SAINT…" is cut off). That breaks your own rule that panels never
  cover the map.

### 3.3 The load detail is dense, and its main buttons compete

**What you see:**

- Six buttons sit in one row with the same weight: Blast, Trucks on DAT, Find
  carriers, Copy, Edit and Delete. The one you most need is not obvious.
- "Rate in replies", the status menu and "Change pickup time" are scattered
  between sections.
- The bottom navigation bar overlaps the bottom of the detail card.

### 3.4 Raw imported values show as they came

**What you see:**

- Weight shows "35000.0 LB" instead of "35,000 lbs".
- Odd imported times show as-is ("12:07am–1:07am, FCFS").
- The formatter exists, but the detail card bypasses it.

### 3.5 Unclear meanings

**What you see:**

- An eye-with-a-slash icon sits beside every rate on the board. It means
  "rate hidden from replies", but nothing says so until you open the load.
- "Select", "Needs rate 8" and the tab counts are very low-contrast grey on
  black.

### 3.6 Screens fade in slowly and look empty at first

**What you see:**

- On a direct link (`/inquiries`, `/carriers`, `/stats`) the panels start
  almost invisible and take a noticeable moment to appear.
- For a split second the screen looks blank or broken.

### 3.7 No mobile or narrow layout

At 800 px wide the board shows about three loads, and panels and the bottom
bar crowd each other. There is no real small-screen layout.

### 3.8 Empty screens are not helpful

With Gmail not connected, Inquiries is a nearly empty black screen with one
small box in the corner. Carriers and Customers say little about what to do
first.

---

## 4. Reliability and safety

- **Running the server locally can email real carriers.** Starting it
  locally also starts the Gmail poller against whatever accounts are in the
  local database, and those accounts hold real Gmail connections. There is no
  "development, never send" guard.
- **Errors are mostly invisible.** Many failures are caught and dropped with
  `.catch(() => {})` (carrier matches, proven lanes, waiting list, Today
  numbers). When they fail, parts of the screen quietly stay empty or stale.
- **Background loops log and carry on, but nobody sees the logs.** Nothing
  tells you "Gmail has not been checked for 20 minutes".
- **Weight and similar fields are stored as free text.** Sorting, totals and
  matching on them are unreliable.

---

## 5. Everything you use daily (none of it may be lost in /betatest)

**Loads**

- Board with Active, Booked and Covered.
- Search by load #, city, state or customer.
- Sort.
- "Needs rate" filter.
- Select many: bulk delete and bulk status.
- Add a load by hand.
- Import a McLeod CSV by button, by dropping it anywhere, or by pasting it.
- DAT export file.
- Load detail:
  - pickup and delivery with times,
  - change pickup time,
  - rate, equipment, weight, commodity,
  - planning comment,
  - extra stops,
  - regulars (gold proven lanes) and carrier cards,
  - status,
  - "rate in replies",
  - custom reply text,
  - click-to-copy load number,
  - copy load,
  - edit,
  - delete.
- Blast email.
- Trucks on DAT: searches DAT, runs the Highway check, emails Pass/Partial
  carriers in Bcc.
- Find carriers for a lane.
- Booking a carrier, with rate and GP, which builds the carrier's lane history.

**Inquiries**

- Queue of carrier emails matched to loads.
- Drafted reply to edit and send.
- Bulk send.
- Reject.
- Re-match to another load.
- Carrier check (MC and Highway).
- "Answered in Gmail" auto-close.
- Optional auto-send for exact load-number matches.
- New-inquiry island popup.
- "Waiting too long" alert.

**Carriers**

- List and starred.
- Profile with lane history, equipment and states.
- Highway Pass/Fail.
- Find for a lane.

**Customers:** list and detail sheet.

**Stats:**

- Booked loads by period (today, yesterday, last 3 days, last week, last
  month, all time, custom).
- Gross profit against the weekly target.
- GP per load.
- Rate paid.

**Everywhere**

- Ctrl K search across loads, carriers and inquiries.
- Today card: booked today against the goal, margin today, reply time.
- Settings:
  - targets,
  - opening screen,
  - notifications,
  - motion,
  - Gmail connect,
  - auto-send,
  - signature.
- Google sign-in or username login.
- Live updates across tabs.
- Install as an app.

---

## What this means for /betatest

1. Fix 1.1 to 1.7 by design:
   - the Gmail check pages through everything and never skips a gap,
   - one check runs at a time,
   - every send is claimed before it goes out, and recorded even if a later
     step fails,
   - a reconnect re-syncs the screen,
   - multi-step changes are all-or-nothing.

   **Caveat:** the Gmail check itself stays in the current app (the design
   keeps one poller). Items 1.1 to 1.3 therefore keep happening there until
   that one check is replaced. Fixing them for real means letting the new
   version's check take over from the old one. That is a decision for you
   (see the proposals).
2. Load in pieces: the shell first, each screen when opened, the map in the
   background.
3. Update one load in place instead of re-downloading all of them. Fetch the
   waiting queue once and share it.
4. A working layout that shows a full screen of loads, with the map as a real
   tool: only the lanes you are looking at, drawn clearly, never covered.
5. One obvious main action per screen, with secondary actions tucked away.
6. Clean formatting of every imported value.
7. Visible health: a small, honest "Gmail checked 30 s ago" signal, and clear
   errors instead of silent blanks.
