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

## Consequences

- Reset depends on the user's mailbox. An account whose email no longer works is still reset by an admin (Admin → Logins → Set password).
- A reset proves control of the mailbox only. It does not replace a second factor.
