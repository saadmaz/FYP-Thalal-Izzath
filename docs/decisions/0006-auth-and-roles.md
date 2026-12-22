# 0006: Sign-in, roles and admin

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

Phase 7 adds logins, roles, scoped views, reader keys and admin. Its acceptance test is: staff can't reach admin, and a reader can only post taps. Until now the API served one organisation, picked by `ORG_SLUG`, to anyone who asked.

## Decisions

1. **Server-side sessions in an httpOnly cookie**, not JWTs.
   - The cookie (`fyp_session`, `SameSite=Lax`, `Secure` in production) holds 32 random bytes. The `sessions` table stores only their SHA-256, so a database leak gives no usable token.
   - Sessions slide: each use extends them by `SESSION_TTL_HOURS` (default 12, one shift). `last_seen_at` is written at most once a minute.
   - Revocation is a delete. Changing a role, deactivating a login or setting a password ends that user's sessions at once. A JWT could not be revoked without a deny list.
   - The web app is served from the same origin as the API (Vite proxy in dev), so the cookie needs no CORS exceptions, and `EventSource` sends it to the realtime stream.
2. **Passwords use argon2id from Node's own `crypto`** (Node ≥ 24.7). Parameters: 19 MiB memory, 2 passes, 1 lane (the OWASP minimum), stored as a PHC string. No native add-on is needed.
   - A login for an unknown email still runs a full hash check, so the response time doesn't reveal which emails exist.
   - Failed sign-ins are limited in memory: 5 per email or 20 per address in 15 minutes, then `429` with `Retry-After`. That is enough for one API process. Several processes would need a shared store.
3. **Every `/v1` route needs a session by default.** A global `onRequest` hook enforces it. A route opts out only with `config.auth: 'public'` (health, login, logout) or `'reader'` (taps and scans, which check the reader key themselves). A reader key is never accepted as a session, so it opens nothing but those two routes. A new route is protected even if its author forgets.
4. **Roles map to permissions in `@fyp/shared`.** The API enforces them, and the web app uses the same table to hide controls.

   | Role       | May                                                                   |
   | ---------- | --------------------------------------------------------------------- |
   | OWNER      | everything, including admin                                           |
   | MANAGER    | everything except admin (the storekeeper runs the shared store)       |
   | LEAD       | move equipment, report faults, pack and send kits, acknowledge alerts |
   | MAINTAINER | report faults, repair, record maintenance, acknowledge alerts         |
   | STAFF      | report faults; their own custody comes from tapping at a reader       |

   Everyone signed in can read everything. Visibility is what the group asked for (§2), so scoping applies to actions only.

5. **A LEAD is scoped to their home business**, taken from the person linked to their login. They may act on an asset their business owns or is using, and on kits for their business. A LEAD with no linked person can act on nothing. Owners and managers work group-wide.
6. **The actor is recorded.** Web actions write `actor_user_id` on each custody event, now a foreign key to `users`. Reader taps still record the card holder as the person. A fault reported from the web names the signed-in user's person as reporter, and a service record defaults to them as the performer.
7. **Admin deactivates rather than deletes** logins, people, cards and readers, because the custody log refers to them. The API refuses to demote or deactivate the last active owner (409 `LAST_OWNER`). A card UID that is already a tag (or another card) is refused, so a reader never confuses a person with an asset. A reader's key is shown once at creation or rotation; only its hash is stored.

## Consequences

- `ORG_SLUG` is gone; the organisation comes from the signed-in user.
- Tests sign in: `createTestApp()` sends the owner's session by default, and `as(role)` signs in as one of the seeded users.
- Dev logins are seeded with one shared password (`SEED_USER_PASSWORD`, default documented in the README). They are for local use only.
- Not done: self-service password reset (needs email), two-factor sign-in and CSRF tokens. `SameSite=Lax` and JSON-only bodies cover CSRF for a same-origin app. Add tokens if the API is ever opened to other origins.
