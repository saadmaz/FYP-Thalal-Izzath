# 0009: Password reset and two-factor sign-in

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

Phase 7 left two gaps in sign-in (ADR 0006):

- A forgotten password needed the owner to set a new one in Admin.
- An owner or manager account was protected by its password alone.

Both accounts can move every asset and change every login, so they are worth protecting more.

## Decisions

1. **Password reset by email, with a single-use link.**
   - `POST /v1/auth/password-reset/request` always answers `202`, whether or not the email has an account, so the form can't be used to find out who works there.
   - For an active account it stores a new token and emails a link. The token is 32 random bytes and lasts 30 minutes, and a new link replaces any earlier one. Like session cookies, only the token's SHA-256 is stored.
   - The email is sent without waiting for SMTP, so a known address doesn't answer measurably slower.
   - Requests are limited to 3 an hour per email and 20 per address, so the form can't flood an inbox.
   - **The token sits in the link's `#fragment`** (`/reset-password#token=…`). Browsers never send a fragment to a server, so it stays out of proxy and server logs and out of `Referer` headers. After a successful reset, the page removes it from the address bar.
   - `POST /v1/auth/password-reset/confirm` claims the token with one conditional update (unused, not expired, account active). Two concurrent uses can't both succeed. It then sets the password and **ends every session of that user**, as an admin password change does.
2. **Email through SMTP when `SMTP_URL` is set** (nodemailer), from `MAIL_FROM`.
   - Without SMTP, emails go to the API log. In development the log shows the whole message, so the link can be copied from the terminal.
   - In production, only a warning with the recipient and subject is logged. A reset link in a log would let anyone who reads the log take over the account.
   - The test suite captures emails in memory.
3. **Two-factor sign-in with an authenticator app (TOTP, RFC 6238)**, optional per user and set up in **Your account**.
   - Standard parameters, so any authenticator app works: HMAC-SHA1, 6 digits, 30 seconds. The code is implemented on Node's `crypto` (about 100 lines with base32, checked against the RFC 4226 and RFC 6238 test values), so the server needs no extra dependency. The web app draws the QR code with `qrcode`.
   - **Enrolment:**
     - Setting up stores a new 160-bit secret.
     - It is enforced only after the user types a first correct code, which proves the app has the secret.
     - The user then gets 10 single-use recovery codes, shown once. Only their SHA-256 is stored.
   - **Secrets are encrypted at rest** with AES-256-GCM under `TOTP_ENCRYPTION_KEY`, so a database dump alone can't generate codes. The API refuses to start in production without the key. Development and tests use a fixed key that is never used in production.
   - **Sign-in becomes two steps:**
     - A right password for a 2FA account answers `{ mfaRequired, challenge }` instead of setting a cookie.
     - `POST /v1/auth/login/totp` takes the challenge and an authenticator or recovery code.
     - A challenge lasts 5 minutes and ends after 5 wrong codes. Wrong codes also count towards the per-email sign-in limit, so guessing can't continue with fresh challenges.
   - **No code works twice.** The last accepted 30-second step is stored, and a code for that step or an earlier one is refused. The claim is one conditional update, so two simultaneous requests can't both use one code. One step of clock drift either way is allowed.
   - **Turning it off:** turning it off needs the password. An admin can reset it for someone who lost their phone (Admin → Logins → Reset 2FA), which also signs that user out everywhere. Admin shows who has it on.
   - The pending challenges live in memory, like the sign-in limiter. A restart only means signing in again.

## Consequences

- Reset depends on the user's mailbox. An account whose email no longer works is still reset by an admin (Admin → Logins → Set password).
- A reset proves control of the mailbox only. A password reset does not turn off two-factor sign-in, so an account with 2FA still needs the code after a reset.
- 2FA is optional, not enforced per role. Enforcing it for owners and managers is a later step once everyone has an authenticator app.
- Losing `TOTP_ENCRYPTION_KEY` makes every stored secret unreadable. Affected users then need an admin reset and must enrol again.
