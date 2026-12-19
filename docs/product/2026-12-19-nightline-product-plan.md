# Nightline: product plan

**Status:** draft for review · 19 Dec 2026 · branch `feature/cinematic-redesign`
**Mockup:** `docs/design/concept/board3.html`. To open it, start the `concept` preview, then go to `/board3.html`.
**Background research:** `docs/product/2026-12-19-brokerage-domain-map.md`

---

## 1. What we are building

Nightline is a freight brokerage system that we can sell to other brokerages. It does everything McLeod PowerBroker does for the brokerage side of the business, but a broker can learn it in an hour instead of a week. On top of that, it does things McLeod doesn't:

- reads the market for you, including what the posting comments say
- keeps each broker's personal board clean on its own
- treats email inquiries as part of the workflow, not a separate inbox

**Who uses it:**

| Role | Lives in | Cares about |
|---|---|---|
| Carrier sales rep | Open / Same-day / My board, load popup, market check | Covering loads fast at a good margin |
| Account manager | Customers, quotes, covered/in-transit loads | Customer rates, on-time, updates |
| Dispatcher / track & trace | In transit, check calls | Where every truck is, who is late |
| Billing / back office | Delivered, Accounting | PODs, invoices, carrier pay |
| Owner / team lead | Reports, all boards | Margin, coverage, rep performance |

**Design rules.** Every screen must follow these:

1. **Only useful information.** A field earns its place if someone acts on it. A load does not need a progress bar once it is delivered, and a shared board does not need a count of how many carriers asked about a load. If nobody uses a field, it is removed.
2. **Tabs show exactly what their name says.** "Open" shows open loads only. "Same-day" shows open loads that pick up today. Covered loads never appear there.
3. **Status is shown quietly.** A late load gets a red pickup time. That's all: no badges, no glow, no pulsing.
4. **Sortable everything.** Click any column header to sort it, and click again to reverse. Each tab remembers its own sort.
5. **One click to the details.** Clicking a row opens the full-screen load popup, laid out in clear sections.
6. **No AI-generated look.** No gradient blobs, no glassmorphism, no emoji, no "✨ AI insights", no fake confidence scores. Every number is explained in plain words.
7. **Fast.** 500+ loads scroll smoothly, search answers as you type, and live changes show up within a second.

---

## 2. Visual system

### 2.1 Type
- **IBM Plex Sans** for the interface, at 13px base, with weights 400 and 500 (600 only for the wordmark).
- **IBM Plex Mono** for every number: times, money, miles, load numbers. Digits line up in columns, so a sorted list of rates reads like a ledger.
- Sizes: 11.5 (meta), 13 (body), 14 (card titles), 20 (key figures), 28 (load title). No other sizes.

### 2.2 Colour schemes

Each scheme is a full combination: background family, two accents, and its own red and green. It is never a single hue swapped out. Users pick one under **Theme** in the top bar, it is saved for each user, and a brokerage can set its default.

| Scheme | Base | Accent 1 (actions, selection) | Accent 2 (targets, highlights) |
|---|---|---|---|
| **Harbor** (default) | Deep sea-green black `#0A1214` | Aqua `#6FE0C6` | Amber `#F2B861` |
| **Ember** | Warm charcoal `#110D0B` | Coral `#FF9466` | Sand `#E8D27C` |
| **Paper** (light) | Warm paper `#F2EFE7` | Cobalt `#2C45F2` | Burnt orange `#C9620E` |
| **Rose** | Plum black `#130C0F` | Rose `#FF93AE` | Mint `#9EDCCB` |
| **Graphite** | Neutral `#0E0E0F` | Signal yellow `#E9E25B` | Sky `#7DC4FF` |

**Brokerages can brand it** (this is what we sell): logo, product name and one accent of their own. The system generates the rest of the scheme from that accent and checks contrast (WCAG AA for text).

### 2.3 Motion

Motion is only used where it explains what happened:

- **Load popup:** rises 18px and fades in over 600 ms (`cubic-bezier(.19,1,.22,1)`).
- **Covered by a teammate:** the row slides out (800 ms), so you see why it left your board.
- **Theme change:** a 400 ms cross-fade.
- **Nothing loops** or pulses. `prefers-reduced-motion` turns all motion off.

---

## 3. The load board (the main screen)

### 3.1 Tabs

**Built-in tabs,** always present:

| Tab | Shows exactly |
|---|---|
| Open | Loads with no carrier |
| Same-day | Open loads picking up today |
| My board | Open loads I starred or I'm working. Loads that someone covers are removed automatically. |
| Covered | Booked, not picked up yet |
| In transit | Picked up, not delivered |
| Delivered | Delivered in the last 7 days (the range is adjustable) |

**Custom views:** "+ New view" builds a tab from filters.
- **Filters:** status, pickup day, equipment, customer, rep, origin or destination state, region, miles, margin, posted or not posted, POD missing, not invoiced.
- **Presets** to start from: Same-day, My covered, Uncovered tomorrow, Reefer, Missing POD, Not posted, Low margin.
- **Sharing:** a view can be private, shared with a team, or shared with the whole company. A manager can **push** a view to everyone, and it shows up as a tab for them.
- **Personal choice:** each user decides which tabs they see and in what order (drag to reorder, close with ✕).
- **Counts:** each tab shows a live count.

### 3.2 Columns per tab

Columns change with the tab, because what you need changes with the status.

| Tab | Columns |
|---|---|
| Open, Same-day, My board | Pickup · Load · Origin · Destination · Miles · Equipment · Customer · Rate · Target pay · Market · Posted · Rep · ☆ |
| Covered | Pickup · Load · Origin · Destination · Equipment · Customer · Carrier · Rate · Carrier pay · Margin · Booked by |
| In transit | Pickup · Load · Origin · Destination · Carrier · Progress · ETA · Rate · Margin |
| Delivered | Load · Origin · Destination · Carrier · Rate · Carrier pay · Margin · POD · Invoice |

- **Column picker:** you can add or remove any column (weight, commodity, reference numbers, delivery date and so on). The column set is saved with the view.
- **Sorting:** click a header to sort, Shift-click to add a second sort key.
- **Colour is used sparingly:**
  - Pickup time is red when the truck is late.
  - Margin is red when it is under the brokerage's minimum (10% by default, set per company).
  - Market is red when your target is more than 6% under the market.

### 3.3 Personal board ("My board")
- **How loads get on it:** star ☆ any open load, or it is added automatically when you start working it (make an offer, call a carrier, or open the market check).
- **How loads come off it:** when **anyone** covers a load, it is removed from every personal board within a second, using a server push over websocket. If the load was yours, you get a short notice: "Maria covered Chicago → Atlanta, removed from your board".
- **Working lock:** while a rep is working a load, their initials show on it for everyone. Nobody is blocked, but this stops two reps calling the same carrier.
- **Saved filters:** each rep's My board can add their own filters (e.g. only reefer), so it shows what they actually work.

### 3.4 Search and keyboard
- `/` opens search across load number, cities, carrier, customer and reference numbers. Typing filters the current tab, and Enter jumps to the first match.
- `j` / `k` move between rows, Enter opens a load, Esc closes it, `s` stars a load, `b` books one.
- `Ctrl K` opens the command bar: "book 48103 Ruiz 1950", "post all same-day", "new load".

---

## 4. Load popup (full screen)

It opens over the board with 14px of margin. The board stays where you left it underneath.

**Header:** load number, status pill, customer and rep, then the lane in 28px type, then one line with pickup, delivery, equipment, weight and rate. Actions sit on the right and change with the status:

| Status | Main action | Other actions |
|---|---|---|
| Open | Book carrier | Post or refresh, ☆ My board, Edit |
| Covered | Send dispatch | Edit, Cancel carrier |
| In transit | Check call (Call driver if late) | Update customer, Edit |
| Delivered | Send invoice (Request POD if POD is missing) | Edit |

**Sections** (tabs inside the popup):

1. **Overview**
   - **Left column:**
     - **Stops:** pickup and delivery cards with company, address, window, appointment number, contact and notes. Extra stops are listed in order.
     - **Freight:** commodity, weight, equipment, pieces, temperature, hazmat, dimensions.
     - **Market rate check:** open loads only (section 5).
   - **Right column:**
     - **Money:** linehaul, fuel surcharge and accessorials, then what the customer pays, carrier pay or target, and the margin in dollars and percent.
     - **Carrier:**
       - If covered: company, MC/DOT, insurance expiry, driver, phone, truck and trailer.
       - If in transit: last location and ETA as well.
       - If open: **Carriers to call**, ranked, with the reason and an Offer button.
     - **References:** PO, BOL, pickup and delivery numbers, customer reference.
     - **Notes:** shared with the team, with author and time.
2. **Documents:** rate confirmation, BOL, POD, invoice and lumper receipts. Each shows "On file" or "Missing". You can drag files in, email them in (each load has its own address), or have the driver upload them.
3. **Activity:** everything that happened to the load: who changed what and when, plus emails, calls and status changes. This is the audit trail.
4. **Tracking** (in transit only): a map of pings, check calls and ETA history.
5. **Accounting** (delivered only): invoice status, carrier pay status, quick pay, disputes.

---

## 5. Market rate check (new feature)

**Question it answers:** "What will a carrier really take for *this* load right now?" The answer is backed by evidence you can see.

### 5.1 Sources
1. **Load board postings:** DAT and Truckstop, through their APIs under the brokerage's own subscription. We fetch similar postings: the same equipment, origin and destination each within 75 mi (adjustable), from the last 72 h.
2. **Our own history:** what we actually paid on this lane and nearby lanes over the last 90 days. This is the most trustworthy source.
3. **Rate indexes:** DAT RateView or Greenscreens averages, if the brokerage has them.
4. **Inbound emails:** carriers quoting a price in replies to our postings.

### 5.2 Reading the comments

Each posting's comment is parsed into structured factors. We use rules first and an LLM only as a fallback, for phrases the rules don't catch. The LLM must return JSON that we validate.

| Factor | Examples in comments | Effect |
|---|---|---|
| Team required | "team", "hot", "expedite" | Excluded (not comparable) |
| Partial / LTL | "partial", "14 ft", "LTL" | Excluded |
| Tarps | "tarps", "4 ft tarp" | −$75…150 from posted |
| Hazmat | "hazmat", "HM endorsement" | −$100…200 |
| TWIC / port | "TWIC", "port" | −$40…60 |
| Extra stops | "3 stops", "multi-stop" | −$50 per extra stop |
| Tight delivery | "must deliver by", "no exceptions" | −$40…80 |
| Drop and hook | "drop and hook", "D&H" | +$40…80 (easier freight pays less, so we add it back) |
| No appointment | "FCFS" | +$20…40 |
| Neutral | quick pay, lumper reimbursed, detention terms | No change, but shown |

- **Where the amounts come from:** each adjustment is learned from our own booked loads (posted vs. paid, grouped by factor). Until there is enough history, the defaults above apply. Admins can edit them.
- **How it is shown:** the comment is quoted with the matched words underlined, and the adjustment appears as a small tag ("TWIC −$45").

### 5.3 What the broker sees
- **Four figures:**
  - Suggested offer: the median of comparable postings, minus 3%.
  - Like-for-like median.
  - Our last 6 on this lane.
  - DAT 7-day average per mile.
- **A range strip:** each comparable posting as a dot, the middle half shaded, and your target marked.
- **A table of every posting:** source, age, lane with how far each end is from ours, posted rate, the quoted comment with tags, and the adjusted rate. Excluded postings are greyed out and say why.
- **One plain sentence explaining the result,** e.g. "11 postings… 2 left out (team, partial)… your target of $1,990 is inside the range."
- **Filters** to widen or narrow the search: distance, days, include partials, include team.
- **Not a black box:** it never shows a confidence score or "AI says". Every number traces back to rows you can see.

### 5.4 Where else it appears
- The **Market** column on Open, Same-day and My board (cached and refreshed every 30 min).
- An optional alert when your target is more than 6% under the market.
- Quoting a customer (section 7): the same engine, run from the customer side.

### 5.5 Legal and data
- DAT and Truckstop data is used only under the customer brokerage's own subscription and its terms. We do not scrape, and we do not pool one company's data into another company's view.
- Rates and postings are stored per company (per tenant).

---

## 6. Everything else McLeod does, and what we do better

| Area | McLeod PowerBroker | Nightline |
|---|---|---|
| Order entry | Long multi-tab form | One-screen form. Paste a customer email or tender and the fields fill themselves, with each extracted field highlighted for you to confirm. |
| CSV / EDI import | Yes | CSV with a column-mapping step (saved per customer), EDI 204/990/214/210 |
| Posting to boards | Through integrations | Auto-post when a load is created, auto-refresh, and **auto-remove** the moment it is covered. Bulk post or refresh from any view. |
| Carrier offers | Manual | Offer from the popup. A waterfall offers carriers in order until one accepts. |
| Inquiries / email | Outside the system | Inbox matches carrier emails to loads, drafts a reply with the rate, and threads it into the load's Activity. Old inquiries close themselves once the load is covered. |
| Carrier vetting | Integrations (Highway, RMIS) | Built-in checks at booking: MC/DOT status, insurance, authority age, identity changes, double-brokering signals. Booking is blocked if a check fails, unless a manager overrides it. |
| Rate confirmation | Templates | Generated on book, sent for e-signature, and the status shows in Documents |
| Tracking | Check calls, ELD integrations | ELD or app pings plus check calls. Late is flagged automatically (red pickup time), with an "Update customer" button that sends a templated email. |
| POD and billing | Back-office modules | The POD arrives through the driver app or email, the invoice is generated automatically, and the load moves to Delivered → Invoiced → Paid |
| Carrier pay | A/P module | Pay status, quick pay with fee, factoring company remit-to |
| Customer portal | Add-on | A tracking link per load and a portal per customer |
| Reports | Crystal-style reports | Live views: margin by rep, customer and lane; coverage time; on-time; DSO; missing PODs. Export to CSV. |
| Permissions | Complex | Roles (rep, AM, dispatcher, billing, manager, admin) plus team scoping |
| Proven lanes | — | Exact city and state on both ends with overlapping equipment (VR counts as both V and R). Proven lanes rank carriers to call higher. |

---

## 7. Other sections (top navigation)

**Carriers**
- Directory with vetting status, lanes run, on-time rate, last load and contacts.
- A carrier's page shows their lanes as a list, their documents, and their insurance with expiry.

**Customers**
- Accounts with contract rates, credit limit, open loads and margin.
- Quote builder that uses the market engine.

**Inbox**
- Carrier emails matched to loads, with drafted replies.
- Only shows inquiries for loads that are still open. The rest are filed away automatically.

**Accounting**
- Receivables: invoices with their age.
- Payables: carrier pay, quick pay and disputes.
- PODs missing.

**Reports**
- Dashboards built from the same view engine as the board, so anything you can filter, you can chart.

---

## 8. Architecture, built to sell

- **Front end:** React + TypeScript + Vite.
  - Table: TanStack Table plus row virtualization, so 5,000 rows stay smooth.
  - Server state: TanStack Query.
  - Live updates: websocket.
  - Design tokens as CSS variables, which is how themes and brokerage branding work.
- **Back end:** Node + TypeScript.
  - Postgres (moving from MySQL, for row-level security and JSONB).
  - Redis for pub/sub and caching.
  - A job queue for posting, refresh, rate checks and email.
- **Multi-tenant from day one:** every row carries a `company_id`, enforced by Postgres row-level security.
- **Integrations as adapters behind one interface:**
  - load boards: DAT, Truckstop
  - email: Gmail, Outlook
  - ELD: Samsara, Motive
  - vetting: Highway, RMIS
  - accounting: QuickBooks
  - EDI
- **Events:** every change to a load is an event (`load.covered`, `load.posted`…). The events feed three things:
  - Activity tab
  - audit
  - live board updates (that's how "remove from every My board" works)
- **Views are stored as JSON filter specs,** with an owner and a share scope. That way the same spec drives tabs, reports and alerts.
- **Security:**
  - SSO (Google, Microsoft)
  - 2FA
  - roles and permissions
  - audit log
  - encrypted secrets
  - SOC 2 readiness checklist

---

## 8a. Dispatch and integrations (Highway, Macropoint, Trucker Tools)

### Booking a carrier (the dispatch screen)

"Book carrier", or Offer next to any suggested carrier, opens one screen with four parts:

1. **Carrier.** Search by name or MC. The list is the carriers synced from Highway, each with its Highway status:
   - **Approved** can be booked.
   - **Review** can be booked only with a manager's approval, and the reason is shown.
   - **Blocked** can't be booked. Instead it shows why (e.g. insurance cancelled).
   - If the carrier isn't in the list, "Send a Highway onboarding invite".
2. **Carrier rate.**
   - Linehaul and fuel are filled in from the target.
   - One-click accessorials: detention, lumper, stop-off, TONU, layover.
   - Live total and margin, against the minimum margin and the market rate.
3. **Driver and equipment.** Driver, cell, truck and trailer. These can be added later, but they are required before pickup.
4. **Send and track.**
   - Rate con through Highway (secured), or by email.
   - Tracking via Macropoint, Trucker Tools, or none.

**Booking does all of this at once:**
- The load moves to Covered.
- It comes off every board and every inbox thread.
- The rate con goes out through Highway.
- The tracking request is texted to the driver.
- Everything is logged in Activity.

### Status shown on the load
- **Rate con:** Sent → Opened → Signed. This comes from Highway webhooks.
- **Tracking:** Waiting for driver → Accepted → Live. This comes from Macropoint or Trucker Tools webhooks. Pings show in the load's Tracking tab, and a late ETA turns the pickup or ETA time red.
- **Columns:** Covered shows *Rate con* and *Tracking*, and In transit shows *Tracking*. This lets a dispatcher sort and spot every unsigned rate con or driver who hasn't accepted tracking.

### Highway → Carriers
- Every carrier onboarded in Highway shows up in Carriers automatically, marked New. This comes from a webhook, with a nightly full sync as a safety net.
- Highway status changes are pushed immediately: insurance, authority, identity, contact changes. A carrier moved to Review or Blocked can't be booked without approval.
- Nightline never stores a carrier that Highway has not vetted. A manager can add one manually only with an override, and that override is recorded in the audit log.

### Connector design
Each provider is an adapter behind one interface, so swapping providers or adding new ones (RMIS, Carrier Assure, FourKites, project44) never touches the screens:

```
CarrierSource   listCarriers(since) · getCarrier(mc) · invite(email) · onWebhook(evt)
RateConSender   send(load, carrier, pdf) -> id · status(id) · onWebhook(evt)
TrackingProvider start(load, driverCell) -> id · stop(id) · onWebhook(evt)   // pings, ETA, accepted
LoadBoard       post(load) · refresh(id) · remove(id) · comps(lane, equip, days)
```

- **Webhooks:** they land on `/hooks/<provider>/<company>`. Each one is checked against the provider's signature, then turned into our own events (`carrier.onboarded`, `carrier.status_changed`, `ratecon.signed`, `tracking.accepted`, `location.update`), which update the screen live.
- **API keys:** each company stores its own keys, encrypted, on the Integrations page.
- **Demo data:** until a key is added, the connector runs on demo data and is clearly labelled "Demo data".

### What needs the provider's API (for the owner)
- **Highway:** carrier list and webhooks, plus rate con sending. Confirm the plan includes API access and the rate con feature.
- **Macropoint and Trucker Tools:** a broker API account for each, to create tracking requests and receive pings.
- **DAT and Truckstop:** posting API, plus rate and comps API.

## 9. Build order

| Phase | Scope | Done when |
|---|---|---|
| 0 · Foundation | Tenant model, auth and roles, design tokens and themes, event bus | Two companies run side by side with fully separate data |
| 1 · Board | Strict tabs, sortable virtual table, custom views and presets, My board with live removal, search, keyboard | A rep can work 500 loads all day without McLeod's load screen |
| 2 · Load popup and dispatch | Overview, Documents, Activity, Tracking; dispatch screen; Highway carrier sync and secured rate cons; Macropoint and Trucker Tools tracking; editing | Every field McLeod's order screen has can be seen and edited |
| 3 · Posting and inbox | DAT and Truckstop post, refresh and auto-remove; inbox matching and drafted replies | Covering a load takes it off every board and every inbox thread |
| 4 · Market rate check | Comps fetch, comment parser, adjustment learning, Market column | Suggested offer within ±5% of the actual booked pay on 70% of loads (backtested) |
| 5 · Tracking and close-out | ELD and check calls, late detection, POD, invoicing, carrier pay | A load goes from tender to paid without leaving Nightline |
| 6 · Sell it | Brokerage branding, onboarding wizard, CSV/EDI import, billing, customer portal | A new brokerage self-onboards in one day |

**Migration from the current app:** keep the current app live on `feature/nightline-3d` until phase 3 reaches parity. Then migrate the data:
- loads
- carriers
- customers
- proven lanes
- inquiry history

---

## 10. Open questions for the owner

1. Do we have DAT and Truckstop **API** access (not just a login)? Market rate check and auto-posting depend on it.
2. Is the minimum margin for the red flag 10% for everyone, or does it vary by customer?
3. Is a new load posted automatically, or does the rep post it?
4. Should managers be able to see and edit every rep's My board?
5. Do we keep MySQL for now and move to Postgres in phase 0, or later?
