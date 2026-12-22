# HANDOFF — Shared Equipment Tracking for Multi-Site Small Service Businesses

> **Status:** Phases 0–7 done; Phase 8 built, with its live demo waiting on the reader and tags (docs/hardware.md); Phase 9 done; Phase 10 scripts done with RQ1, RQ2 (localhost) and RQ4 (simulated) results in docs/evaluation/results.md. Remaining: the hardware and user studies (docs/evaluation/protocol.md). See §10.
> **Last updated:** 2026-12-22
> **Read this first.** It covers the project's scope, research framing, decisions already made, the existing prototype (and its known defects), the target architecture, the data model, the code layout, the build order, and the open questions.

---

## 0. TL;DR

- **What we're building:** a low-cost system for small businesses that **share or rotate equipment across several sites, brands, and staff members**. It records **who has each item (custody), where it is (location), and when it needs servicing (maintenance)**, and it shows all of this on one live dashboard.
- **How custody is captured:** a person taps their **NFC staff card**, then taps the **NFC tag on the item** at a reader on the rack (or with a phone). The backend records an append-only event, and the React dashboard updates live.
- **Why it's a research gap:** existing tools assume **one organisation tracking its own assets at one location**. They are priced per seat and are heavy to set up. No tool targets small groups whose **owner, holder, and location of an item are three different things** that change daily.
- **Reference case:** the STTPS group, with **STOPWASH** (car-wash outlet), **TANK SUDDA** (mobile tank-cleaning vans), and **POLISH STATION** (detailing). They share one **Central Storage** hub on Saranankara Road, plus an outlet at Katubedda and mobile vans.
- **Starting point:** `docs/reference/INVCv1.0.html` is a single-file React prototype. It is the UI/UX reference only. The real system is a new TypeScript monorepo (§9).
- **The earlier proposal** (`docs/reference/earlier-proposal-workforce-platform.md`, covering forecasting, Genetic Algorithm scheduling and payroll) is **out of scope**. §2.3 lists what to reuse from it.

---

## 1. Domain and Positioning

The project spans three areas, so it has no single short label:

| Lens                                                             | What it contributes                                                                                            |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Information Systems / Enterprise Software Engineering** (core) | Multi-tenant data model, custody event log, API, dashboard, role-based access                                  |
| **IoT-enabled Systems**                                          | NFC (optionally QR/BLE) tagging, rack readers, tap-to-record capture                                           |
| **SME Informatics / Small-Business Digital Transformation**      | The business case: affordability, minimal training, no per-seat pricing, replacing spreadsheets and paper logs |

**One-line topic:** _Multi-business / multi-location equipment tracking for small service businesses that share or rotate equipment across sites and staff._

---

## 2. Problem and Research Gap

### 2.1 Problem

Small service groups (cleaning, detailing, mobile field service, repair) often run **several related ventures** from **one shared equipment pool**. Each day, a pressure washer may leave central storage in a mobile van, get handed to another technician, be lent to a sister brand's outlet, and come back faulty. The records today are spreadsheets, WhatsApp messages, and memory. This causes:

- Lost or "who has it?" equipment, and time wasted searching.
- No clear accountability when an item comes back damaged.
- Overdue returns that nobody notices until a job needs the item.
- Maintenance that is missed or done late, causing breakdowns on site.
- Double-booking across brands, because each brand keeps its own records.

### 2.2 Market check (done by the student)

- **Enterprise platforms** are built for construction, fleet, or large multi-department organisations. They need heavy setup and charge per seat.
- **Mid-market tools** are lighter, but they are still priced and structured around **one organisation tracking its own assets**, and they cost a lot.
- **What a genuinely small business needs:**
  1. The live location and holder of tools that move between people.
  2. A shared view the whole team can open **without per-seat pricing**.
  3. A simple, trustworthy history log.
  4. Tags cheap enough to put on many items without a second thought.

  Current tools over-deliver on complex enterprise features and under-deliver on these simple needs.

### 2.3 Research gap (canonical wording)

> **Current equipment tracking solutions assume a single-organization, single-location context, leaving small businesses that share equipment across multiple sites or related ventures without an affordable, purpose-built way to track custody, location, and maintenance.**

### 2.4 Proposed research questions (draft: confirm with the supervisor)

| ID   | Question                                                                                                                                                                           | How it's measured                                                                                                         |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| RQ1  | Can a data model that separates **owner business**, **current holder**, and **current location** represent cross-venture equipment sharing without duplicate records or conflicts? | Scenario walkthroughs (lend, return, transfer, fault); count of conflicting or duplicate states (target 0); schema review |
| RQ2  | Can **low-cost NFC capture** (NTAG stickers plus a USB reader or phone) record custody changes accurately and fast enough for everyday use?                                        | Tap read success rate, time from tap to dashboard update, cost per tagged item, cost per reader point                     |
| RQ3  | Does the system cut the time and errors involved in **locating equipment and confirming custody**, compared with the current spreadsheet/paper process?                            | Task-based study: time to answer "where is X / who has X", error rate, physical-count-vs-system accuracy audit            |
| RQ4  | Do automated **overdue-return and maintenance-due alerts** reduce missed returns and late servicing?                                                                               | Overdue items before and after; maintenance tasks done on time (simulated over a time window if real data is too short)   |
| (UX) | Can non-technical staff use it with minimal training?                                                                                                                              | SUS (System Usability Scale) score; onboarding time                                                                       |

### 2.5 What to reuse and what to drop from the earlier proposal

The earlier document (`earlier-proposal-workforce-platform.md`) proposed demand forecasting, Genetic Algorithm staff+equipment scheduling, and payroll budget caps. **That is a different and much larger project. Do not implement it.**

- **Reuse:** the stakeholder analysis (§3.3 there), the multi-brand shared-resource framing (§3.2), the requirements table style, the testing approach (§17), the privacy and governance principles (§18), and the risk-register format (§22).
- **Drop:** forecasting, the GA solver, payroll/budget optimisation, SLA coverage, and Gini fairness.
- **Possible "future work" line:** utilisation analytics from the custody log could later feed demand-aware allocation.

---

## 3. Users and Stakeholders

| Role                                                     | Needs                                                                 | System role                                    |
| -------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------- |
| **Group owner / admin**                                  | See everything across all businesses; control costs; trust the log    | `OWNER`: all businesses, settings, users       |
| **Storekeeper / warehouse manager** (e.g. "Sahan M.")    | Receive stock, issue and accept equipment, see what's out and overdue | `MANAGER`: one or more sites                   |
| **Site / brand lead** (e.g. outlet specialist, van lead) | Know what their team holds; request items; report faults              | `LEAD`: their business and sites               |
| **Technician / field staff**                             | Tap to take or return quickly; report faults with no typing           | `STAFF`: tap only, plus a minimal mobile view  |
| **Maintenance person**                                   | See what's due or faulty; mark it repaired                            | `MAINTAINER` (could just be a flag on MANAGER) |

**Design rule:** pricing and permissions are **not per seat**. Everyone at a site can view the board, and only actions require a role.

---

## 4. Scope

### In scope (MVP, then FYP final)

1. **Multi-tenant hierarchy:** Organisation → Businesses (brands) → Sites (storage hub, outlet, vehicle) → Storage locations (rack → shelf → bay).
2. **Two item kinds:**
   - **Serialised assets** (equipment with an identity: pressure washer, polisher). These are tracked by custody.
   - **Stock items** (consumables counted by quantity: shampoo litres, gloves). These are tracked by quantity per location.
3. **Owner ≠ holder ≠ location:** an asset is owned by one business, may be held by a person from another business, and sits at a site.
4. **NFC tap capture:** staff card tap followed by asset tag tap means check-out or check-in (it toggles based on current state). Rack readers post to the API.
5. **Kits ("crates")**, which the prototype calls buckets: a named group checked out together to a project, van, or person.
6. **Append-only custody event log** with full history per asset, person, and site.
7. **Live dashboard** pushed over WebSocket/SSE: KPI cards, a rack visualiser, a "who has what" view, and an overdue list.
8. **Maintenance:** plans (every N days, or every N checkouts or usage hours), due dates, fault reporting, and a repair workflow.
9. **Scheduler (cron) and alerts:** overdue returns, maintenance due or overdue, low stock, and faults. The dashboard shows them in-app, and email or WhatsApp delivery is optional (stretch goal).
10. **CSV/XLSX import and export** of assets, stock and staff for onboarding (the prototype already has an Excel upload).
11. **Authentication and roles** (§3).

### Out of scope

GPS or live vehicle tracking, BLE beacons (only discussed in the report as an alternative), purchasing or procurement, accounting, payroll, forecasting or optimisation (§2.5), a native mobile app (use a PWA instead), and POS/ERP integration.

### Stretch goals (only if time allows)

- QR fallback labels for items where NFC is impractical (metal surfaces: see §8.3).
- Web NFC tap from an Android phone, so a site can work with no fixed reader.
- Offline queue on the reader agent.
- Alert delivery by email or WhatsApp.

---

## 5. Existing Assets in the Repo

| File                                                    | What it is                                                                                                                                          | How to use it                                                                                                                                                                    |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/reference/INVCv1.0.html`                          | Single-file React 18 + Tailwind (CDN, in-browser Babel) prototype, "STTPS.CO Inventory Control". About 1,500 lines. All state is in memory.         | **UI and behaviour reference only.** Port components into `apps/web`; don't extend the file.                                                                                     |
| `docs/reference/dashboard-screenshot.jpg`               | Newer screenshot of the prototype: KPI cards (Total / In Stock / Low-Critical / Dispatched), a 2D rack, a Crates column, and the shelf detail panel | **This is the visual target** for the dashboard. Note that the KPI cards and flat rack in the screenshot are newer than the HTML file, which has a 3D SVG rack and no KPI cards. |
| `docs/reference/architecture-sketch.jpg`                | NFC readers → Backend API → React app; Backend → Shared DB → Maintenance scheduler (cron) → Alerts                                                  | Basis of §7                                                                                                                                                                      |
| `docs/reference/earlier-proposal-workforce-platform.md` | Superseded, larger proposal                                                                                                                         | See §2.5                                                                                                                                                                         |

### 5.1 What the prototype already shows well (keep this UX)

- The rack → shelf → bay visual metaphor, with status colours (green = in stock, amber = low, grey = dispatched, rose = malfunction).
- The two item kinds: equipment (has `equipmentCode` like `STTPSWPM001` and a holder) and stock (has `qty`, `maxQty`, `unit`).
- Equipment codes `STTPS` + a 3-letter type + a 3-digit sequence (`eqTypeOf`, `equipmentCodeFor`).
- **Crates:** drag an item into a crate, confirm (staff name, code, quantity), and the crate shows READY or OUT.
- Marking faulty and repaired, returning to inventory, a repair queue at the hub.
- Brand filter (STOPWASH / TANK SUDDA / POLISH STATION / BOTH), suppliers, audit log, CSV export, Excel quantity import.
- Seed data (`INITIAL_SHELVES`, `EMPLOYEES`, `INITIAL_SUPPLIERS`) makes a **good realistic seed** for `packages/db/seed.ts`.

### 5.2 Known defects and limits in the prototype (don't port these)

| #   | Issue                                                                                                                | Where                                               | Consequence                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | Passcode `5252` is hardcoded client-side, and a "demo passcode" button is shown                                      | `handleLoginSubmit`, login screen                   | No real auth                                                                              |
| 2   | All state lives in React memory                                                                                      | whole app                                           | A refresh loses everything, and there is no multi-user view                               |
| 3   | Check-in writes a log with `type: 'CHECKOUT'`                                                                        | `handleCheckIn`, `handleCheckInAll`                 | The audit log is wrong                                                                    |
| 4   | `handleCheckInAll` matches `c.checkedOutTo === bucket.owner`, but crate dispatch sets `checkedOutTo: bucket.project` | `handleCheckInAll` vs `handleConfirmBucketDispatch` | "Check in all" can miss items                                                             |
| 5   | `handleConfirmCheckout` empties the crate's items when it is confirmed out                                           | `handleConfirmCheckout`                             | The crate no longer knows what it holds, so a later return can't be itemised              |
| 6   | `handleMoveItemToShelf` captures `item` inside one `setShelves` updater, then reads it straight after                | `handleMoveItemToShelf`                             | Depends on React running the updater eagerly, so the item can be removed and not re-added |
| 7   | Log IDs come from `Date.now().toString().slice(-3)`, and several logs are written in a loop                          | many handlers                                       | Duplicate IDs and React key collisions                                                    |
| 8   | Stock status thresholds are inconsistent (`<= 5` in dispatch, percentage bands in the Excel import)                  | dispatch vs `handleExcelConfirm`                    | The same quantity shows different statuses                                                |
| 9   | Three overlapping custody paths: Check Out/In modal, Dispatch modal, and crate drag-drop                             | item inspector, crates                              | Conflicting state fields (`holder`, `checkedOutBy`, `status`)                             |
| 10  | Excel import matches on exact item name                                                                              | `handleExcelFile`                                   | Fragile; should match on code or barcode                                                  |
| 11  | Babel in the browser plus CDN Tailwind                                                                               | `<head>`                                            | Not production-suitable                                                                   |

**Root cause behind 3–6 and 9:** custody is stored as **mutable fields on the item** instead of being **derived from an event log**. The new design fixes this structurally (§6.2).

---

## 6. Domain Model

### 6.1 Core entities

```
Organisation (the group, e.g. STTPS)
 ├─ Business (brand / venture: STOPWASH, TANK SUDDA, POLISH STATION)
 ├─ Site (type: HUB | OUTLET | VEHICLE | CLIENT_SITE)   e.g. Central Storage · Saranankara Road, Katubedda Outlet, Mobile Van #1
 │   └─ StorageLocation (rack → shelf → bay; path like "R1/S06/A2")
 ├─ Person (staff; homeBusiness; may work across businesses)
 │   └─ Credential (NFC card UID, optional PIN; 1..n per person)
 ├─ User (login account → Person, role, scoped businesses/sites)
 ├─ Reader (device id, site, storageLocation?, api key, lastSeen)
 ├─ AssetType (code like WPM/SEP/HRE, name, default maintenance plan)
 ├─ Asset (serialised): equipmentCode, name, ownerBusiness, assetType, homeLocation, status, serial, colour
 │   └─ Tag (NFC UID / QR payload → asset; 1..n, can be retired)
 ├─ StockItem (consumable): sku/barcode, name, ownerBusiness ('SHARED' allowed), unit, reorderLevel, maxQty
 │   └─ StockLevel (stockItem × storageLocation → qty)
 ├─ Kit ("crate"): name/project, leadPerson, colour, state READY|OUT
 │   └─ KitLine (asset or stockItem+qty currently in the kit)
 ├─ CustodyEvent  (APPEND-ONLY — the source of truth)
 ├─ MaintenancePlan (per assetType or per asset: intervalDays | intervalUses | intervalHours)
 ├─ MaintenanceRecord (scheduled|done, by, notes, cost?)
 ├─ FaultReport (asset, reportedBy, note, photo?, resolvedBy/At)
 ├─ Alert (type, severity, subject, status OPEN|ACK|RESOLVED, dedupeKey)
 └─ Supplier (kept from prototype, low priority)
```

### 6.2 Custody as an event log (key design decision)

`CustodyEvent` is **insert-only**. The current state of an asset (holder, location, status) is a **projection** of those events, kept in an `AssetState` table that is updated **in the same DB transaction** as the event insert.

```
CustodyEvent {
  id (uuid/ulid), orgId, occurredAt, recordedAt,
  type: CHECK_OUT | CHECK_IN | TRANSFER | LEND | RETURN_LEND |
        MOVE_LOCATION | KIT_OUT | KIT_IN | STOCK_ISSUE | STOCK_RECEIVE | STOCK_ADJUST |
        FAULT_REPORTED | SENT_FOR_REPAIR | REPAIRED | RETIRED,
  assetId? | stockItemId?, qty?,
  fromPersonId?, toPersonId?, fromSiteId?, toSiteId?, fromLocationId?, toLocationId?,
  forBusinessId?      // which venture is using it (enables cross-venture lending)
  kitId?, dueBackAt?, note?,
  source: NFC_READER | WEB | MOBILE_WEB_NFC | IMPORT | SYSTEM,
  readerId?, actorUserId?, idempotencyKey (unique)
}
```

**Asset status state machine:**

```
AVAILABLE ──CHECK_OUT/KIT_OUT/LEND──▶ IN_USE ──CHECK_IN/KIT_IN/RETURN_LEND──▶ AVAILABLE
    │                                   │
    └──FAULT_REPORTED──▶ FAULTY ◀───────┘
                           │ SENT_FOR_REPAIR ▶ IN_REPAIR ──REPAIRED──▶ AVAILABLE
any ──RETIRED──▶ RETIRED (terminal)
```

The domain layer rejects invalid transitions, for example `CHECK_OUT` while `IN_USE` (the API answers 409 and the reader beeps the error tone). **Unit-test this state machine first.**

**Three distinct fields, never merged:**

- `ownerBusinessId`: who owns the item. This rarely changes.
- `holderPersonId` and `usingBusinessId`: who has it now, and for which venture.
- `siteId` and `locationId`: where it physically is.

Separating these is how RQ1 is answered.

### 6.3 Stock

Stock levels are per location. `STOCK_ISSUE` and `STOCK_RECEIVE` change `StockLevel.qty` in the same transaction as the event. Status is derived from **one** rule:

- `qty == 0` → OUT
- `qty <= reorderLevel` → LOW
- otherwise → OK

This fixes defect #8.

### 6.4 Alerts the cron job produces

| Alert                 | Rule (configurable)                                                                             | Dedupe key                            |
| --------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------- |
| `OVERDUE_RETURN`      | `AssetState.status = IN_USE` and `now > dueBackAt` (default due-back = end of shift or N hours) | `overdue:{assetId}:{checkoutEventId}` |
| `MAINTENANCE_DUE`     | `nextDueAt - now <= leadDays`                                                                   | `maint:{assetId}:{planId}:{dueDate}`  |
| `MAINTENANCE_OVERDUE` | `now > nextDueAt`                                                                               | same, with severity escalated         |
| `LOW_STOCK`           | `qty <= reorderLevel`                                                                           | `stock:{stockItemId}:{locationId}`    |
| `FAULT_OPEN`          | open `FaultReport` older than X hours                                                           | `fault:{faultId}`                     |
| `READER_OFFLINE`      | `Reader.lastSeen` older than 10 min                                                             | `reader:{readerId}`                   |

The job must be **idempotent**: running it twice must not create duplicate alerts.

---

## 7. Architecture

Based on `docs/reference/architecture-sketch.jpg`, with small refinements:

```
┌──────────────────┐   HTTPS (API key per reader)   ┌──────────────────────────┐   WS/SSE   ┌────────────────────┐
│ NFC reader agent │ ─────────────────────────────▶ │ Backend API              │ ─────────▶ │ React web app      │
│ (per rack)       │   POST /v1/taps                │  REST + realtime         │ ◀───────── │ dashboard, admin,  │
│ ACR122U + Pi /   │ ◀───────────────────────────── │  auth, domain, events    │   REST     │ mobile tap (PWA)   │
│ laptop, or phone │   result → beep/LED            └────────────┬─────────────┘            └────────────────────┘
└──────────────────┘                                             │ SQL (transactions)
                                                    ┌────────────▼─────────────┐
                                                    │ PostgreSQL (shared DB)   │
                                                    │ orgs, assets, events...  │
                                                    └────────────┬─────────────┘
                                                                 │
                                                    ┌────────────▼─────────────┐      ┌──────────────────────┐
                                                    │ Scheduler worker (cron)  │ ───▶ │ Alerts: in-app feed, │
                                                    │ overdue / maintenance /  │      │ (stretch) email/WA   │
                                                    │ low stock / reader health│      └──────────────────────┘
                                                    └──────────────────────────┘
```

### 7.1 Tap flow (the core interaction)

1. The person taps their **staff card** on the reader. The agent holds it as a "session" for about 15 seconds and shows a green LED or name.
2. The person taps the **asset tag**. The agent sends `POST /v1/taps { readerId, cardUid, tagUid, tappedAt, idempotencyKey }`.
3. The API resolves the card to a Person and the tag to an Asset. The domain service decides the action:
   - Asset `AVAILABLE` → `CHECK_OUT` to that person, at the reader's site, with the default `dueBackAt`.
   - Asset `IN_USE` by the same person → `CHECK_IN` to the reader's location.
   - Asset `IN_USE` by another person → `TRANSFER` (handover). This is allowed and logged with both people.
   - Asset `FAULTY` or `IN_REPAIR` → reject with a message.
4. The API inserts the event and updates `AssetState` in one transaction, then publishes the realtime update.
5. The API responds `{ result: 'CHECKED_OUT' | ..., message }`, and the agent plays the matching tone.
6. Dashboards update in under 2 seconds (target; measure it for RQ2).

A **tag tap with no card session** means "show info" only. Nothing is recorded.

### 7.2 Key technical decisions

| Decision      | Choice                                                                                                                                                                                                                 | Reason                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Language      | **TypeScript end-to-end**                                                                                                                                                                                              | One language across web, API, agent and shared schemas; the prototype is already React |
| Monorepo      | **pnpm workspaces + Turborepo**                                                                                                                                                                                        | Shared `packages/shared` types and zod schemas between API, web and agent              |
| Web           | **React 19 + Vite + Tailwind v4 + TanStack Query + React Router**                                                                                                                                                      | Same stack as the prototype minus CDN Babel; Tailwind theme carries over               |
| API           | **Fastify + zod** (via `fastify-type-provider-zod`)                                                                                                                                                                    | Fast, typed, schema-first; OpenAPI generation for the report                           |
| DB / ORM      | **PostgreSQL + Prisma**                                                                                                                                                                                                | Relational fits custody and hierarchy; Prisma migrations and seed are simple           |
| Realtime      | **Server-Sent Events** (fallback: socket.io)                                                                                                                                                                           | One-way push is all the dashboard needs; simpler than WebSockets                       |
| Scheduler     | **`node-cron` in a separate `apps/worker` process**                                                                                                                                                                    | Matches the sketch; keeps the API stateless                                            |
| Auth          | Email + password (argon2) → httpOnly session cookie; per-reader API keys                                                                                                                                               | No third-party dependency; roles enforced in the API                                   |
| NFC hardware  | **NTAG213/215 stickers** (use on-metal variants for metal bodies) + **ACR122U USB reader** via the `nfc-pcsc` npm package, on a Raspberry Pi or old laptop                                                             | Cheapest proven combination; the UID read is enough                                    |
| Phone tapping | **Web NFC (`NDEFReader`)**, Chrome on Android only                                                                                                                                                                     | Zero-hardware option; iOS Safari doesn't support Web NFC                               |
| Tests         | Vitest (unit), Supertest/`fastify.inject` (API), Playwright (a few end-to-end flows)                                                                                                                                   |                                                                                        |
| Toolchain     | TypeScript pinned to `~6.0` (typescript-eslint 8 does not support TS 7 yet); workspace packages ship TS source, `tsx` runs it in dev, `tsup` bundles api/worker for production. See `docs/decisions/0001-toolchain.md` |                                                                                        |
| Local dev     | `docker compose` for Postgres                                                                                                                                                                                          |                                                                                        |

> **Security note:** tag UIDs can be cloned, and that's fine for this threat model (accountability, not anti-theft). Write that in the report as a stated limitation. Never trust the client for the person's identity: it always comes from a card UID verified server-side, or from a logged-in session.

---

## 8. API Surface (v1, first cut)

```
POST   /v1/auth/login | /v1/auth/logout | GET /v1/auth/me
POST   /v1/taps                          (reader API key)   → resolves + records custody
GET    /v1/realtime                      (SSE stream: asset.changed, stock.changed, alert.*)

GET    /v1/orgs/:org/businesses | sites | locations (tree) | people | readers
CRUD   /v1/assets           ?business=&site=&status=&holder=&q=
GET    /v1/assets/:id/history
POST   /v1/assets/:id/actions   { type: CHECK_OUT|CHECK_IN|TRANSFER|LEND|MOVE|FAULT|REPAIR|RETIRE, ... }   (manual / web path — same domain service as taps)
CRUD   /v1/stock-items ; POST /v1/stock-items/:id/movements { ISSUE|RECEIVE|ADJUST, locationId, qty }
CRUD   /v1/kits ; POST /v1/kits/:id/out | /in ; POST /v1/kits/:id/lines
GET    /v1/events               (audit log, filterable, paginated, CSV export)
CRUD   /v1/maintenance/plans ; GET /v1/maintenance/due ; POST /v1/maintenance/records
GET    /v1/alerts ; POST /v1/alerts/:id/ack | resolve
POST   /v1/import/:entity  (CSV/XLSX → dry-run preview → commit) ; GET /v1/export/:entity
GET    /v1/dashboard/summary    (KPI cards)
```

**Rule:** taps and web buttons call the **same** `custody.service` function. There is one code path for custody (fixes defect #9).

---

## 9. Code Structure

```
FYP-Thalal-Izzath/
├─ HANDOFF.md                      ← this file
├─ README.md                       ← quick start
├─ package.json                    ← root scripts (dev, build, test, lint, db:*)
├─ pnpm-workspace.yaml
├─ turbo.json
├─ docker-compose.yml              ← postgres (+ adminer)
├─ .env.example                    ← DATABASE_URL, SESSION_SECRET, READER_* … (no real secrets committed)
├─ .github/workflows/ci.yml        ← lint + typecheck + test
│
├─ apps/
│  ├─ api/                         ← Fastify backend
│  │  ├─ src/
│  │  │  ├─ server.ts              ← build app, register plugins & routes
│  │  │  ├─ config.ts              ← env parsing (zod)
│  │  │  ├─ plugins/               ← auth (session), readerAuth (api key), prisma, sse, errorHandler
│  │  │  ├─ modules/               ← one folder per bounded area: routes + service + repo
│  │  │  │  ├─ auth/
│  │  │  │  ├─ org/                ← businesses, sites, locations tree, people, readers
│  │  │  │  ├─ assets/
│  │  │  │  ├─ custody/            ← custody.service.ts (THE state machine), taps.routes.ts
│  │  │  │  ├─ stock/
│  │  │  │  ├─ kits/
│  │  │  │  ├─ maintenance/
│  │  │  │  ├─ alerts/
│  │  │  │  ├─ events/             ← audit log queries + CSV export
│  │  │  │  ├─ importExport/       ← CSV/XLSX parse → validate → preview → commit
│  │  │  │  └─ dashboard/          ← KPI summary
│  │  │  └─ realtime/              ← in-process pub/sub → SSE (Postgres LISTEN/NOTIFY so worker can publish)
│  │  └─ test/                     ← API tests with fastify.inject + test DB
│  │
│  ├─ worker/                      ← scheduler (cron)
│  │  └─ src/
│  │     ├─ index.ts               ← registers jobs
│  │     └─ jobs/                  ← overdueReturns.ts, maintenanceDue.ts, lowStock.ts, readerHealth.ts
│  │
│  ├─ web/                         ← React dashboard (ported from INVCv1.0)
│  │  ├─ index.html
│  │  ├─ src/
│  │  │  ├─ main.tsx, App.tsx, routes.tsx
│  │  │  ├─ api/                   ← typed client (fetch + TanStack Query hooks), sse.ts
│  │  │  ├─ features/
│  │  │  │  ├─ dashboard/          ← KpiCards, OverdueList, AlertFeed
│  │  │  │  ├─ rack/               ← RackVisualizer, ShelfPanel, BayCard (port from prototype)
│  │  │  │  ├─ assets/             ← AssetTable, AssetDetail, AssetHistoryTimeline
│  │  │  │  ├─ custody/            ← WhoHasWhat, CheckOutDialog, TransferDialog, MobileTap (Web NFC)
│  │  │  │  ├─ kits/               ← CratesColumn, KitDialog (drag & drop from rack)
│  │  │  │  ├─ stock/
│  │  │  │  ├─ maintenance/
│  │  │  │  ├─ alerts/
│  │  │  │  ├─ audit/
│  │  │  │  ├─ import/             ← upload + dry-run preview table
│  │  │  │  └─ admin/              ← businesses, sites, people, readers, users
│  │  │  ├─ components/ui/         ← StatusBadge, IconChip, Modal, Button… (from prototype)
│  │  │  ├─ lib/                   ← formatting, equipment code helpers, colour shade()
│  │  │  └─ styles/tailwind.css    ← theme from prototype (canvas, mint, coral, charcoal)
│  │  └─ tailwind.config.ts
│  │
│  └─ reader-agent/                ← runs next to each rack reader
│     └─ src/
│        ├─ index.ts               ← card→tag session logic, posts to /v1/taps
│        ├─ drivers/
│        │  ├─ pcsc.ts             ← ACR122U via nfc-pcsc
│        │  └─ simulator.ts        ← keyboard/CLI fake reader for dev & evaluation runs
│        ├─ feedback.ts            ← beep/LED/console output
│        └─ queue.ts               ← (stretch) offline retry queue with idempotency keys
│
├─ packages/
│  ├─ shared/                      ← zod schemas + TS types + enums (EventType, AssetStatus, Role), state-machine table
│  ├─ db/                          ← prisma/schema.prisma, migrations, seed.ts (STTPS seed from prototype)
│  └─ config/                      ← shared tsconfig, eslint, prettier
│
├─ docs/
│  ├─ reference/                   ← prototype, screenshots, sketch, earlier proposal (read-only)
│  ├─ architecture.md              ← diagrams (C4 context/container), sequence diagram of tap flow
│  ├─ data-model.md                ← ERD + state machine
│  ├─ decisions/                   ← ADRs: 0001-typescript-monorepo, 0002-event-log-custody, 0003-nfc-hardware …
│  └─ evaluation/                  ← test plans, scenario scripts, SUS form, results CSVs
│
└─ scripts/
   ├─ simulate-day.ts              ← generates a realistic day of taps via the simulator (for RQ2/RQ4 evaluation)
   └─ tag-encode.md                ← how to register new tags/cards
```

**Why this shape:**

- `custody.service.ts` in the API, with the transition table in `packages/shared`, is the single source of custody logic. The web UI imports the same table to enable or disable buttons.
- `reader-agent/drivers/simulator.ts` lets you build and evaluate everything **before any hardware arrives**, and it generates repeatable evaluation data.
- The worker is a separate process, as in the sketch, so cron load never blocks the API.

---

## 10. Build Plan (phases, each ending in a demoable state)

| Phase                                     | Deliverable                                                                                                                           | Done when                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **0. Scaffold** ✅ 2026-12-22             | Monorepo, docker Postgres, CI, lint/typecheck, README                                                                                 | `pnpm dev` starts api + web + worker; CI green                                        |
| **1. Data model + seed** ✅ 2026-12-22    | Prisma schema (§6), migrations, STTPS seed ported from `INITIAL_SHELVES` / `EMPLOYEES`                                                | `pnpm db:seed` gives 3 businesses, hub, outlet, 2 vans, 6 shelves, ~20 items, 5 staff |
| **2. Custody core** ✅ 2026-12-22         | State machine in `shared`, `custody.service`, `/v1/taps`, `/v1/assets/:id/actions`, history endpoint, unit tests for every transition | All transitions are tested, and invalid ones return 409                               |
| **3. Simulator + realtime** ✅ 2026-12-22 | `reader-agent` with simulator driver; SSE stream                                                                                      | Typing a card+tag in the simulator updates an open browser within 2 s                 |
| **4. Dashboard port** ✅ 2026-12-22       | KPI cards, rack visualiser, shelf panel, who-has-what, asset detail + timeline, audit log                                             | Matches the screenshot layout; all data from the API                                  |
| **5. Kits + stock** ✅ 2026-12-22         | Crates with drag-and-drop (KIT_OUT/IN keep lines), stock movements, derived stock status                                              | Defects #4, #5, #8 can't reproduce                                                    |
| **6. Maintenance + alerts** ✅ 2026-12-22 | Plans, due list, fault → repair flow, worker jobs, alert feed                                                                         | Simulated time jump produces correct, de-duplicated alerts                            |
| **7. Auth + roles + admin** ✅ 2026-12-22 | Login, roles, scoped views, reader API keys, admin CRUD                                                                               | Staff can't access admin; readers can only POST taps                                  |
| **8. Real hardware** 🛠 built 2026-12-22   | `pcsc` driver with ACR122U + NTAG stickers; Web NFC mobile tap page                                                                   | 20+ real tags registered; live tap demo                                               |
| **9. Import/export** ✅ 2026-12-22        | CSV/XLSX dry-run preview + commit (match by code/barcode, not name)                                                                   | Round-trip export → import yields no changes                                          |
| **10. Evaluation** 🛠 2026-12-22           | Run the §11 studies, write results to `docs/evaluation/`                                                                              | Numbers for RQ1–RQ4 + SUS                                                             |

**Priority if time runs short:** Phases 0–4 and 6 are the minimum viable FYP. Kits, import and Web NFC are nice-to-have.

---

## 11. Evaluation Plan

| Measure                       | Method                                                                                                                                 | Target (proposed)                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Model correctness (RQ1)       | Scripted scenarios: lend STOPWASH → TANK SUDDA, handover between techs, fault mid-loan, return to a different site; assert projections | 0 inconsistent states                       |
| Read success rate (RQ2)       | 200+ real taps across tag types (plastic, on-metal)                                                                                    | ≥ 98 % first-tap success                    |
| Tap → dashboard latency (RQ2) | Timestamp at agent vs SSE receipt in browser, LAN and 4G                                                                               | p95 < 2 s                                   |
| Cost (RQ2)                    | Bill of materials: cost per tag, per reader point, monthly hosting                                                                     | Report LKR/USD per tagged item and per site |
| Locate-task time (RQ3)        | Participants answer "where is X / who has X" with spreadsheet vs system (counterbalanced)                                              | Significant reduction; report mean ± CI     |
| Inventory accuracy (RQ3)      | Physical count vs system after a simulated or real week                                                                                | Discrepancy % (lower than baseline)         |
| Alert effectiveness (RQ4)     | `scripts/simulate-day.ts` over N simulated days, with vs without alerts                                                                | Fewer overdue-hours and missed maintenance  |
| Usability                     | SUS questionnaire with 5–10 staff or proxies                                                                                           | SUS ≥ 68 (above average)                    |

Keep every evaluation run reproducible: seed, scenario script and output CSV go in `docs/evaluation/`. If evaluation uses simulated data, say so; don't present it as live operational data.

---

## 12. Non-Functional Requirements

- **Cost:** must run on one small VPS (or free tier) plus Postgres; no per-seat licensing in the design.
- **Usability:** a tap must need no screen interaction; core web flows take at most 3 clicks.
- **Performance:** tap → recorded in under 500 ms server-side; dashboard push in under 2 s.
- **Integrity:** events are append-only; every state change has an actor, a source and a timestamp; idempotency keys prevent double taps from double-recording.
- **Privacy:** store only name, role, card UID and business for staff. No phone numbers are needed in the MVP.
- **Accessibility:** status never conveyed by colour alone (badge text plus icon), and keyboard navigable.
- **Secrets:** use `.env` only, never committed; per-reader API keys are stored hashed.

---

## 13. Risks

| Risk                                 | Mitigation                                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| NFC on metal equipment won't read    | Buy on-metal NTAG tags; QR fallback label; test early (Phase 8 can start ordering in Phase 0) |
| Hardware arrives late                | The simulator driver makes the hardware optional until Phase 8                                |
| Staff forget to tap                  | Overdue alerts; "unconfirmed handover" view; discuss as a behavioural limitation              |
| Scope creep back into forecasting/GA | §2.5 says no; record any idea in "future work"                                                |
| Real business data unavailable       | STTPS seed plus simulated days; state it clearly in the report                                |
| Web NFC limited to Android Chrome    | Document it; the USB reader is the primary path                                               |

---

## 14. Open Questions (resolve with the student or supervisor)

1. **Supervisor sign-off on the pivot** away from the workforce/GA proposal to this equipment-tracking scope, and on the RQs in §2.4.
2. **Is a real pilot possible** with STTPS (one rack, about 20 tagged items, one week)? This decides whether RQ3 and RQ4 use real or simulated data.
3. **Default due-back rule:** end of shift, a fixed number of hours, or set per kit?
4. ~~**Lending across businesses:** is approval needed, or is it log-only?~~ Resolved for now as log-only; see `docs/decisions/0002-custody-model.md`. Revisit with the supervisor.
5. **Hosting target** for the demo: local laptop, VPS, or cloud free tier?
6. **Hardware budget:** confirm ACR122U (about 1 per rack) and the number of tags to buy.
7. **Does "Dispatch"** in the prototype (sending consumables to an outlet with a downloadable dispatch note) stay as a feature? It maps to `STOCK_ISSUE` with a destination site and a printable note. _Partly answered: the issue itself is built (ADR 0004); the printable note is still open._

---

## 15. Conventions for Whoever Picks This Up

- Feature branches → PR → merge commit; conventional commits (`feat:`, `fix:`, `docs:` …); small logical commits.
- No AI attribution anywhere (commits, PRs, code comments).
- Write an ADR in `docs/decisions/` whenever you change a decision in §7.2.
- Keep `docs/reference/` read-only. It is the historical record of where the project started.
- Update the **Status** line and §10 progress at the top of this file at the end of each work session.
