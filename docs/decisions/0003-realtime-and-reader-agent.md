# 0003: Realtime updates and the reader agent

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

Phase 3 must show a tap on an open dashboard within 2 seconds. Custody changes come from the API, through taps and web actions. Alerts will come from the worker, which runs as a separate process (Phase 6). Cheap USB readers such as the ACR122U report only a UID and cannot tell a staff card from an asset tag.

## Decisions

1. **Server-Sent Events, not WebSockets.** Traffic goes one way only, from server to browser. SSE runs over plain HTTP: it passes through the Vite proxy and ordinary reverse proxies, and `EventSource` reconnects by itself. Browser commands keep using REST. Endpoint: `GET /v1/realtime`. Event names are the message `type` (`asset.changed`, `stock.changed`, `alert.changed`).
2. **Postgres LISTEN/NOTIFY as the bus.** `executeAssetCommand` calls `pg_notify('fyp_realtime', …)` inside the custody transaction. Postgres delivers a notification only after its transaction commits, so a rejected or rolled-back change never reaches a screen. The worker can publish the same way without a direct link to the API. Each API process holds one dedicated `LISTEN` connection, which reconnects with backoff, and feeds an in-memory hub that filters by organisation. No Redis is needed at this scale.
3. **Thin messages.** A message carries ids and the commit time, never asset data. Clients refetch through the normal REST endpoints. This keeps a single source of truth, keeps NOTIFY payloads far below the 8 KB limit, and the `at` field lets us measure commit-to-screen latency for evaluation.
4. **Raw scans, with the session held at the reader.** `POST /v1/scans` takes one UID. The server classifies it: a staff card returns `CARD`, and an asset tag is treated as a tap, using the `sessionCardUid` sent by the agent. The agent keeps the card session (30 s idle timeout, extended on each tag) because it lives at the rack. The server stays stateless, and `POST /v1/taps` remains for readers that already pair a card with a tag.
5. **Agent retries are idempotent.** Each scan gets a fresh UUID idempotency key. On a network error or 5xx, the agent retries with the same key, so a scan that reached the server is never recorded twice.
6. **Drivers behind one interface.** `ReaderDriver.start(onScan)` is shared by the keyboard simulator (now) and the PC/SC driver (Phase 8). The simulator accepts seeded aliases (`card van1`, `tag HRE001`), raw UIDs and `wait`. A scenario file piped into it replays a shift the same way every time, for demos and evaluation.

## Consequences

- One extra Postgres connection per API instance.
- A notification sent while a listener is reconnecting is lost. The Phase 4 dashboard refetches its queries on reconnect, so a missed message only delays the screen; it never corrupts data.
- Server-side session state was considered and rejected. It would tie a reader to one API instance, and it gets session expiry wrong when the clock at the rack and the clock on the server disagree.
