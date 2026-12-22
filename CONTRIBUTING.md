# Contributing

This repository holds a final-year project. It is developed mainly by its author, but issues and suggestions from supervisors, reviewers and pilot participants are welcome.

Before changing anything, read **[HANDOFF.md](HANDOFF.md)**. It is the source of truth for scope, the data model, architecture decisions and the phase plan.

## Getting set up

Follow the quick start in the [README](README.md#quick-start). You need Node.js 24+, pnpm 12 and Docker.

## Workflow

1. Branch from `main`: `feat/…`, `fix/…`, `docs/…`, `chore/…`.
2. Keep commits small, one logical change each, using [Conventional Commits](https://www.conventionalcommits.org/) (`feat(api): …`, `fix(web): …`, `docs: …`).
3. Before pushing, run:
   ```bash
   pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
   ```
4. Open a pull request using the template. CI must pass.
5. Pull requests are merged with a merge commit (no squash).

## Ground rules

- **Custody logic lives in one place.** It goes in `custody.service` in the API, with the transition table in `packages/shared`. NFC taps and web buttons must call the same code path.
- **Custody events are append-only.** Never update or delete a `CustodyEvent`; record a correcting event instead.
- **Owner, holder and location stay separate fields.** Don't merge them.
- **No secrets in git.** Use `.env` (ignored) and update `.env.example` when you add a variable.
- **No real personal data in seeds, tests or fixtures.**
- **Record changed decisions.** If you change a decision listed in HANDOFF §7.2, add an ADR in `docs/decisions/`.
- **Keep `docs/reference/` read-only.** It is a historical record.

## Reporting bugs and ideas

Use the issue templates. For security problems, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
