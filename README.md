# Equipment Tracker

Shared equipment tracking for small service businesses that rotate equipment across several sites, brands and staff. It records custody, location and maintenance, captured with NFC taps.

Project context, scope, data model and build plan: **[HANDOFF.md](HANDOFF.md)**.

## Requirements

- Node.js 24 or newer
- pnpm 12 (the version is pinned in `package.json#packageManager`)
- Docker (for the local Postgres database)

## Quick start

```bash
pnpm install
cp .env.example .env      # local settings; never commit .env
pnpm db:up                # Postgres on localhost:5432 (needs Docker running)
pnpm dev                  # api :4000, web :5173, worker
```

Open http://localhost:5173. The page shows **API online** when the web app can reach the API. In development, Vite forwards `/v1/*` to the API.

The database isn't used until Phase 1. Optional DB browser: `docker compose --profile tools up -d adminer`, then http://localhost:8080.

## Scripts (run from the repo root)

| Script                              | What it does                           |
| ----------------------------------- | -------------------------------------- |
| `pnpm dev`                          | Runs api, worker and web in watch mode |
| `pnpm build`                        | Builds every app (`dist/`)             |
| `pnpm typecheck`                    | Runs `tsc` in every package            |
| `pnpm test`                         | Runs the Vitest suites                 |
| `pnpm lint`                         | Runs ESLint over the repo              |
| `pnpm format` / `pnpm format:check` | Runs Prettier (write / check)          |
| `pnpm db:up` / `pnpm db:down`       | Starts / stops the Postgres container  |

CI runs `format:check`, `lint`, `typecheck`, `test` and `build` on every pull request.

## Layout

```
apps/
  api/        Fastify REST API (GET /v1/health so far)
  worker/     Cron scheduler (heartbeat job so far)
  web/        React + Vite + Tailwind dashboard
packages/
  shared/     Zod schemas and domain enums shared by every app
  config/     Shared tsconfig
docs/
  reference/  Original prototype, sketches, earlier proposal (read-only)
  decisions/  Architecture decision records
```

Coming in later phases (see HANDOFF §9 and §10): `packages/db` (Prisma) and `apps/reader-agent` (NFC reader bridge and simulator).
