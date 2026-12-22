# Security Policy

## Status

Equipment Tracker is an academic prototype under active development. It is **not yet intended for production use**. Only the latest commit on `main` is supported.

## Reporting a vulnerability

Please **do not open a public issue** for a security problem. Report it privately through GitHub instead:

**[Report a vulnerability](https://github.com/saadmaz/FYP-Thalal-Izzath/security/advisories/new)** (Security tab → _Report a vulnerability_).

Include what you found, how to reproduce it, and the impact you expect. You should receive an acknowledgement within 7 days.

## Scope

These are in scope:

- API authentication, sessions, role checks and reader API keys.
- Ways to record or alter custody events without authorisation.
- Leaks of staff data (names, NFC card identifiers).
- Injection, cross-site scripting (XSS) or cross-site request forgery (CSRF) in the API or web app.

## Known limitations (by design)

- **NFC tag and card UIDs can be cloned.** The system is built for accountability, not anti-theft. Identity from a tap relies on the card UID being registered, and a cloned card can impersonate its owner. This is documented as a limitation in [HANDOFF.md](HANDOFF.md) §7.2.
- **Seed data and the default `.env.example` values are for local development only.**
