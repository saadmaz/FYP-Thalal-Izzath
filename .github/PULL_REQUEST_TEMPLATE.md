## Summary

<!-- What does this change and why? Link the HANDOFF phase or issue. -->

## Changes

-

## Verification

- [ ] `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build` pass locally
- [ ] Tested manually (describe below), or not needed

<!-- Note anything you could not verify (hardware, Docker, etc.). -->

## Checklist

- [ ] Custody changes go through `custody.service` (no second code path)
- [ ] No secrets or real personal data added
- [ ] `.env.example`, README or HANDOFF updated if behaviour or setup changed
- [ ] ADR added in `docs/decisions/` if a HANDOFF §7.2 decision changed
