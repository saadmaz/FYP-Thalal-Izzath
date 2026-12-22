# Equipment Tracker

**Low-cost, NFC-based tracking of shared equipment for small service businesses that rotate tools across several sites, brands and staff.**

[![CI](https://github.com/saadmaz/FYP-Thalal-Izzath/actions/workflows/ci.yml/badge.svg)](https://github.com/saadmaz/FYP-Thalal-Izzath/actions/workflows/ci.yml)

A technician taps their staff card and then the tag on a pressure washer. The system records who took it, which venture it's working for, where it is, and when it's due back. One live dashboard shows the whole group: what's in storage, what's out and with whom, what's overdue, and what needs servicing.

> Final-year project. Status: **in development**. See the [roadmap](#roadmap).

---

## The problem

Small service groups often run **several related ventures from one shared equipment pool**: a car-wash outlet, mobile tank-cleaning vans, a detailing bay. In a single day, one machine may leave central storage in a van, change hands between technicians, get lent to a sister brand, and come back faulty. Most of these businesses track this with spreadsheets, chat messages and memory. That leads to:

- equipment that is lost or hard to find ("who has the hose reel?")
- no accountability when something comes back damaged
- overdue returns that nobody notices until a job needs the item
- missed maintenance that causes breakdowns on site
- double-booking across brands that keep separate records

## Research gap

> Current equipment tracking solutions assume a single-organization, single-location context, leaving small businesses that share equipment across multiple sites or related ventures without an affordable, purpose-built way to track custody, location, and maintenance.

**Enterprise asset platforms** target construction, fleet or large organisations: heavy setup and per-seat pricing. **Mid-market tools** are lighter, but they still model one organisation tracking its own assets. A small group needs something simpler:

- the live holder and location of each tool
- a shared view with **no per-seat pricing**
- a trustworthy history
- tags cheap enough to stick on everything

## How it works

```mermaid
flowchart LR
  R["NFC reader<br/>(at each rack, or a phone)"] -- "card tap + tag tap" --> API["Backend API<br/>custody service"]
  API --> DB[("PostgreSQL<br/>append-only custody log")]
  API -- live updates --> WEB["React dashboard"]
  DB --> W["Scheduler worker<br/>(cron)"]
  W --> AL["Alerts<br/>overdue · maintenance due · low stock"]
  AL --> WEB
```

1. **Tap card, then tap item.** The backend decides what the tap means: check-out if the item is available, check-in if the same person returns it, handover if someone else has it.
2. **Every change is an append-only custody event.** Current state (holder, location, status) is derived from the log, so history is never overwritten.
3. **Owner, holder and location are separate.** An item owned by one brand can be held by a technician from another brand, at a third site, and the system still shows it correctly.
4. **A scheduler** raises alerts for overdue returns, maintenance that is due or overdue, low consumable stock, and readers that have gone offline.

## Features

| Area                     | What it covers                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Multi-business structure | Organisation → businesses (brands) → sites (hub, outlet, vehicle) → rack / shelf / bay                         |
| Serialised equipment     | Codes like `STTPSWPM001`, NFC tags, owner business, status lifecycle (available → in use → faulty → in repair) |
| Consumable stock         | Quantity per storage location, reorder levels, issue / receive / adjust                                        |
| NFC custody capture      | Staff card + asset tag; USB rack reader or Android phone (Web NFC)                                             |
| Kits ("crates")          | A group of items checked out together for a project, van or person                                             |
| Cross-venture lending    | Lend from one brand to another with a due-back date, fully logged                                              |
| Maintenance              | Service plans by interval, fault reports, repair workflow                                                      |
| Alerts                   | Overdue returns, maintenance due/overdue, low stock, open faults, offline readers                              |
| Live dashboard           | KPIs, rack visualiser, who-has-what, per-item history timeline, audit log with CSV/XLSX download               |
| Import / export          | CSV / XLSX onboarding with dry-run preview                                                                     |
| Sign-in                  | Roles scoped by business, password reset by email, optional two-factor sign-in (authenticator app)             |

Progress against each phase is tracked in the [roadmap](#roadmap).

## Tech stack

| Layer     | Choice                                                                           |
| --------- | -------------------------------------------------------------------------------- |
| Web       | React 19, Vite, Tailwind CSS v4                                                  |
| API       | Node.js 24, Fastify, Zod                                                         |
| Database  | PostgreSQL 17, Prisma                                                            |
| Scheduler | node-cron in a separate worker process                                           |
| NFC       | NTAG213/215 tags, ACR122U USB reader (`nfc-pcsc`), Web NFC on Android            |
| Tooling   | TypeScript, pnpm workspaces, Turborepo, Vitest, ESLint, Prettier, GitHub Actions |

## Getting started

**Requirements:** Node.js 24+, pnpm 12, Docker.

```bash
pnpm install
cp .env.example .env      # local settings; never commit .env
pnpm db:up                # Postgres on localhost:5432
pnpm db:deploy            # apply migrations
pnpm db:seed              # load the reference scenario (empties tables first)
pnpm dev                  # api :4000 · web :5173 · worker
```

Open <http://localhost:5173> and sign in. The API reference (Swagger UI) is at <http://localhost:4000/docs>.

The seed creates four local logins, all with the password `dev-password-change-me` (set `SEED_USER_PASSWORD` to change it). They are for local development only.

| Email                  | Role                  | Can                                                           |
| ---------------------- | --------------------- | ------------------------------------------------------------- |
| `owner@sttps.example`  | Owner                 | everything, including Admin (logins, cards, reader keys)      |
| `store@sttps.example`  | Store manager         | everything except Admin                                       |
| `van1@sttps.example`   | Team lead, TANK SUDDA | move equipment and kits that belong to or are with TANK SUDDA |
| `detail@sttps.example` | Staff                 | view everything and report faults                             |

Try a tap with the seeded central rack reader. This checks the pressure washer out to a staff member:

```bash
curl -X POST localhost:4000/v1/taps \
  -H "authorization: Bearer rdr_dev_central_rack_only_for_local_use" \
  -H 'content-type: application/json' \
  -d '{"cardUid":"04C00000000002","tagUid":"04A00000000002","idempotencyKey":"try-1-0001"}'
```

Or use the reader simulator, which keeps the card session like a real rack reader. Leave <http://localhost:5173> open to see each change arrive live:

```bash
pnpm reader:sim                                                  # type: card detail, tag WPM001, end, help
pnpm reader:sim < apps/reader-agent/scenarios/morning-shift.txt  # replay a scripted shift
```

With a real ACR122U reader, see [docs/hardware.md](docs/hardware.md): `pnpm reader:enrol` prints the UIDs of new tags, and `pnpm reader:usb` runs the rack reader. On an Android phone, the **Tap** page reads tags with Web NFC.

Optional DB browser: `docker compose --profile tools up -d adminer`, then <http://localhost:8080>.

### Scripts

| Script                                                      | What it does                                             |
| ----------------------------------------------------------- | -------------------------------------------------------- |
| `pnpm dev`                                                  | Runs api, worker and web in watch mode                   |
| `pnpm build` / `pnpm typecheck` / `pnpm test` / `pnpm lint` | Build, type-check, test and lint every package           |
| `pnpm format` / `pnpm format:check`                         | Runs Prettier (write / check)                            |
| `pnpm alerts:scan`                                          | One alert pass now; add `--now <ISO time>` to simulate   |
| `pnpm reader:sim`                                           | Runs the reader agent with the keyboard simulator        |
| `pnpm reader:usb`                                           | Runs the reader agent with a USB PC/SC reader            |
| `pnpm reader:enrol`                                         | Prints the UID of each tag or card tapped; sends nothing |
| `pnpm db:up` / `pnpm db:down`                               | Starts / stops the Postgres container                    |
| `pnpm db:migrate`                                           | Creates and applies a migration after a schema change    |
| `pnpm db:deploy`                                            | Applies pending migrations                               |
| `pnpm db:seed`                                              | Resets the tables and loads the reference scenario       |
| `pnpm db:studio`                                            | Opens Prisma Studio                                      |

Database integration tests use a separate database (`TEST_DATABASE_URL`, created automatically for new Docker volumes), so `pnpm test` never touches your dev data.

### Online demo

A read-only demo of the web app is at <https://sttps.app>. It has no API or database: the demo build answers every request from a recorded copy of the seeded sample data, any email and password signs in, and changes are refused. It runs on Cloudflare's free plan as static files.

To refresh and redeploy it, with `pnpm dev` running on a freshly seeded database:

```bash
cd apps/web
SEED_USER_PASSWORD=... pnpm capture:demo   # re-record src/demo/snapshot.json
pnpm build:demo                            # builds dist-demo/
npx wrangler deploy                        # uploads it (wrangler.jsonc)
```

## Project structure

```
apps/
  api/           Fastify REST API + realtime stream
  worker/        Cron scheduler that raises alerts
  web/           React dashboard
  reader-agent/  NFC reader bridge + keyboard simulator
packages/
  shared/        Zod schemas, domain enums, custody state machine
  db/            Prisma schema, migrations and seed
  config/        Shared TypeScript config
docs/
  decisions/     Architecture decision records
  reference/     Original prototype, sketches, earlier proposal (read-only)
```

## Roadmap

| Phase | Deliverable                                        | Status                                             |
| ----- | -------------------------------------------------- | -------------------------------------------------- |
| 0     | Monorepo scaffold, CI, local Postgres              | ✅ Done                                            |
| 1     | Data model and realistic seed                      | ✅ Done                                            |
| 2     | Custody core: state machine, tap endpoint, history | ✅ Done                                            |
| 3     | Reader simulator and realtime updates              | ✅ Done                                            |
| 4     | Dashboard (KPIs, rack, who-has-what, audit log)    | ✅ Done                                            |
| 5     | Kits and consumable stock                          | ✅ Done                                            |
| 6     | Maintenance and alerts                             | ✅ Done                                            |
| 7     | Authentication, roles and admin                    | ✅ Done                                            |
| 8     | Real NFC hardware and phone tapping                | ✅ Built (demo needs hardware)                     |
| 9     | CSV / XLSX import and export                       | ✅ Done                                            |
| 10    | Evaluation                                         | 🛠 Scripts and first results; field studies pending |

## Evaluation

The project will be evaluated on:

- **Model correctness:** cross-venture lending, handovers and faults stay consistent.
- **Capture performance:** tap read success rate and time from tap to dashboard.
- **Cost:** cost per tagged item and per reader point.
- **Task time and accuracy:** time to locate equipment and confirm custody, compared with a spreadsheet baseline.
- **Alerts:** whether alerts reduce overdue returns and missed maintenance.
- **Usability:** System Usability Scale (SUS).

First results ([docs/evaluation/results.md](docs/evaluation/results.md)):

- **RQ1:** 0 inconsistent states across the scripted scenarios, concurrent conflicting requests and a 2,000-operation random walk that includes kits. Every asset rebuilds exactly from its event log.
- **RQ2:** tap to refreshed dashboard p95 of 97 ms on one machine. LAN and 4G runs are still to do.
- **RQ4 (simulated):** alerts cut overdue hours by 45 % and raise on-time servicing from 25 % to 90 %. The direction holds under pessimistic assumptions.

Read rate, cost, task time, inventory accuracy and SUS need the hardware and participants. Protocols and data sheets are ready in [docs/evaluation/](docs/evaluation/). Run the scripted studies with `pnpm eval:rq1`, `pnpm eval:rq2`, `pnpm eval:rq4` and `pnpm eval:studies`. Method: [HANDOFF.md §11](HANDOFF.md#11-evaluation-plan).

## Documentation

- [docs/data-model.md](docs/data-model.md): entities, custody log and database rules
- [HANDOFF.md](HANDOFF.md): scope, domain model, architecture, build plan and open questions
- [docs/decisions/](docs/decisions/): architecture decision records (toolchain, custody model, sign-in and roles, NFC hardware, import and export, password reset and two-factor sign-in)
- [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

## Acknowledgements

The reference scenario and seed data are modelled on a small multi-brand service group in Sri Lanka: a car-wash outlet, mobile tank-cleaning vans and a detailing station, all sharing one central store. All names and identifiers in the seed data are illustrative.
