# 0001 — Toolchain and workspace layout

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

HANDOFF §7.2 chose TypeScript end-to-end in a pnpm + Turborepo monorepo. Phase 0 had to fix concrete versions and decide how workspace packages are consumed.

## Decision

- **pnpm 12** via `packageManager`. Dependency build scripts are blocked by default; only `esbuild` is allowed (`allowBuilds` in `pnpm-workspace.yaml`).
- **TypeScript `~6.0`**, not 7. typescript-eslint 8 declares `typescript <6.1` as its peer range. Revisit when typescript-eslint supports TS 7.
- **Node 24** is the minimum (`engines`) and the CI runtime. `@types/node` is pinned to `^24` so code can't use APIs newer than the CI runtime.
- **React 19** (current stable) instead of the React 18 used by the prototype. Nothing in the plan depends on 18.
- **Tailwind v4** via `@tailwindcss/vite`; the prototype's palette lives in `@theme` in `apps/web/src/styles/tailwind.css`.
- **Internal packages ship TypeScript source** (`"exports": { ".": "./src/index.ts" }`), with no build step of their own:
  - Vite compiles them for `apps/web`.
  - `tsx` runs them in dev for `apps/api` and `apps/worker`.
  - `tsup` bundles them into `dist/` for production (`noExternal: [/^@fyp\//]`).
- **Module resolution `Bundler`**, so relative imports have no file extensions.
- **Line endings are LF** everywhere (`.gitattributes`), so Prettier's check passes on Windows and on CI alike.
- **CI uses `pnpm/setup@v3`.** It installs pnpm and Node and runs a frozen install, replacing `actions/setup-node` and `pnpm/action-setup`.

## Consequences

- There's no separate build order to manage for `packages/*`. If a package ever needs to be published, or run directly by plain `node`, it will need its own build.
- When Prisma is added (Phase 1), its generated client must also be allowed in `allowBuilds` if it uses install scripts.
