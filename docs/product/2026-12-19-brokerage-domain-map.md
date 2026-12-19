# Freight brokerage — domain map

This is what a truckload brokerage actually does, end to end. Every stage is something the new product has to cover. It was written on 2026-12-19 as the groundwork for the full product redesign.

Sources:
- the current BulkPosting app
- McLeod PowerBroker release notes
- 2026 AI-brokerage tool roundups (Parade, Chain, Descartes Tai, Highway, Greenscreens)
- DAT and Truckstop KPI guides
- FreightWaves fraud coverage

See the links at the end.

---

## 1. The life of one load

```
 SELL            PLAN             COVER                 MOVE                    CLOSE
 quote ──► order ──► post ──► offer/tender ──► book ──► dispatch ──► track ──► deliver ──► POD ──► invoice ──► carrier pay
   ▲                   │            │  ▲                  │           │                      │
   └── customer RFP    │            │  └─ tender waterfall │           └─ exceptions          └─ disputes, detention,
                       │            │     (backup carriers)│              (late, breakdown,       lumper, TONU
                       ▼            ▼                      ▼               rejected, theft)
                    load boards  carrier email/calls   rate con signed
                    (DAT, Truckstop) (inquiries, offers)
```

| Stage | What the broker does | What they need to see | Today in BulkPosting |
|---|---|---|---|
| **Quote** | Price a lane for a customer, often with minutes to answer | Market rate (low, average, high), their own lane history, target margin | — |
| **Order** | Enter the load: stops, times, equipment, weight, commodity, customer rate, accessorials, reference numbers | Clean load builder; customer defaults; duplicates | CSV import from McLeod, AI edits |
| **Post** | Push the load to DAT and Truckstop, refresh, remove when covered | What is posted where, how many views and calls | DAT bulk CSV |
| **Offer / tender** | Offer to the best carriers first (regulars), then the market. Negotiate. Run a waterfall if they decline | Ranked carriers with fit, price history and acceptance odds | Proven lanes, regulars, blast |
| **Inquiries** | Carriers email or call about a posted load. Match each to the load, answer with rate and details, or skip | Only inquiries that are still worth answering (fresh, matching, vetted carrier) | Gmail reader, AI match, drafted replies |
| **Book** | Agree a rate, vet the carrier, send the rate confirmation, get it signed | Compliance status, fraud flags, margin before confirming | Booking carrier fields |
| **Dispatch** | Driver name, phone, truck and trailer numbers, ETA to pickup | Dispatch checklist | — |
| **Track** | Check calls or ELD/GPS pings; update the customer | Live position, predicted ETA vs appointment, missed check-ins | — |
| **Exceptions** | Late, breakdown, rejected load, overweight, theft risk | Alert early, with a suggested fix and who to call | — |
| **Deliver / POD** | Get proof of delivery; record detention, lumper, layover, TONU | Missing PODs, accessorial claims | — |
| **Invoice (A/R)** | Bill the customer with the POD; chase payment | Aging, disputes, short-pays | — |
| **Carrier pay (A/P)** | Pay the carrier (standard or quick pay, factoring) | Due dates, holds, quick-pay fees | — |

## 2. The people

- **Carrier sales / track-and-trace rep.** Covers and tracks loads all day. This is our main user and the "new guy".
- **Account manager / customer sales.** Quotes, runs customer relationships and RFPs.
- **Team lead / owner.** Watches margin, workload and risk across the team.
- **Back office.** Handles invoicing, carrier pay and compliance.

A brokerage buying this product has all four. Version 1 must delight the first and serve the third. The others come in later modules.

## 3. What makes brokerage hard (where intelligence pays)

1. **Speed beats everything in coverage.** The first good carrier at a fair rate wins. An inquiry from hours ago usually means the truck is gone. **Freshness decides priority, not "unanswered" status.** This is the user's own rule.
2. **Price.** Too high loses the customer. Too low loses the carrier or the margin. The broker needs market bands, their own history and live negotiation room.
3. **Fraud and double brokering.** Industry losses run into the hundreds of millions of dollars a year. Defences:
   - vetting authority and insurance at onboarding *and* at every booking
   - spotting changed contact details, new MCs and identity mismatches
   - tracking the load to the end
4. **Exceptions.** One late load costs more attention than ten good ones. A late load has to be spotted before the customer calls.
5. **Cash.** Missing PODs and slow invoicing starve the business.

## 4. The KPIs that matter

| KPI | Meaning | Cadence |
|---|---|---|
| Gross margin $ / % per load | Customer rate minus carrier cost | Live, per load and per day |
| Coverage rate | Share of loads covered by a set time before pickup | Live |
| Time to cover | Minutes from posting to booked | Daily |
| Tender acceptance | Share of offers carriers accept at the offered rate | Daily |
| On-time pickup / delivery | Service quality | Daily and weekly |
| Loads per rep | Workload and productivity | Daily |
| Days sales outstanding, missing PODs | Cash health | Weekly |
| Carrier compliance exceptions | Risk | Live |

## 5. What the market sells (2025–2026)

- **McLeod PowerBroker.** The incumbent. It has:
  - order planning and carrier dispatch
  - a carrier manager board and check-call automation
  - TopMatch carrier ranking
  - lane history, a carrier app and detention management
  - in 25.2, role-based dashboards for finance, sales, operations and executives

  It is powerful but dated and dense.
- **AI layers on top of TMSs:**
  - Parade (capacity)
  - Chain Autopilot (negotiates within the broker's start, target and maximum rates)
  - Greenscreens (pricing)
  - Highway and RMIS (vetting)
  - Descartes Tai (TMS plus AI matching, plus track-and-trace agents that call drivers)
  - email triage agents that classify each inbound message as a capacity offer, quote request, check call, rate con or noise

**The gap we aim at:** one product that is *both* the TMS and the intelligence, designed as a single cockpit instead of a TMS with bolt-ons. It should be beautiful and learnable in a day.

## 6. What BulkPosting already does well (keep the logic)

- CSV import from McLeod, plus paste and drop
- DAT bulk export
- Gmail inquiry reading, AI matching, drafted replies, auto-send rules
- Proven lanes and regulars, with the user's equipment rule: VR counts as both V and R
- Carrier history, lane search, customers' carriers, blast emails
- Follow-ups, the daily goal, stats, live updates over websocket

## 7. What a sellable product additionally needs

- **Companies, teams and roles.** Data is scoped per brokerage. There are owner, rep and back-office roles, and loads are assigned to reps.
- **Swappable connections:**
  - email: Gmail and Outlook
  - load boards: DAT and Truckstop
  - TMS import: any CSV through a column-mapping step, with direct McLeod and others later
  - tracking: ELD/GPS providers and SMS
- **Onboarding.** A first-run guide, sample data and explanations on every surface.
- **Audit trail.** Who did what to which load, and when.
- **Branding.** The brokerage's logo and accent colours.

---

Sources:
- [McLeod 25.2: role-based dashboards, AI](https://www.truckinginfo.com/10251439/mcleods-new-tms-release-promises-smarter-planning-faster-invoicing-and-ai-powere)
- [McLeod 24.2: SMS, lane history](https://www.scmr.com/press-releases/mcleod-software-enhances-broker-and-carrier-relationships-and-communication-with-tms-update)
- [PowerBroker functions](https://sourceforge.net/software/product/PowerBroker/)
- [Parade on McLeod](https://www.parade.ai/resources/brand-spotlight-mcleod-offers-a-tried-and-true-software-suite-for-brokerages)
- [Best AI tools for freight brokers 2026](https://www.keelway.com/compare/best-ai-tools-for-freight-brokers-2026)
- [AI agents for brokers 2026](https://blog.gettransport.com/trends-in-logistic/ai-agents-freight-brokers-2026-quote-automation/)
- [Descartes Tai TMS](https://tai-software.com/)
- [Freight broker software overview](https://www.altexsoft.com/blog/freight-broker-software/)
- [Brokerage glossary: statuses, tender waterfall](https://skills.sh/linehaul-ai/linehaulai-claude-marketplace/freight-domain-glossary)
- [Truckstop: broker metrics](https://truckstop.com/blog/freight-broker-metrics/)
- [Triumph: standard broker KPIs](https://triumph.io/blog/broker/the-standardized-performance-kpis-all-freight-brokers-should-measure-and-how-we-get-there/)
- [FreightWaves: margin focus](https://www.freightwaves.com/news/by-the-numbers-becoming-gross-margin-focused)
- [FreightWaves: FMCSA fraud checklist](https://www.freightwaves.com/news/fmcsa-checklist-a-freight-brokers-guide-to-spotting-fraud)
- [TIA on double brokering](https://www.freightwaves.com/news/tias-stark-message-double-brokering-fraud-out-of-control)
- [Cantina Creative on designing HUDs](https://www.provideocoalition.com/cantina-creative-on-designing-huds-for-movies-and-real-life/)
