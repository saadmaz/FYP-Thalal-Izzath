# 0002 — Custody model: append-only log, pure state machine, tap semantics

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

The prototype stored custody as editable fields on each item, and changed them along three separate code paths: the check-out modal, the dispatch modal and crate drag-and-drop. That design caused most of the defects listed in HANDOFF §5.2. The new system also needs to answer RQ1: can owner, holder and location be represented separately for equipment shared across ventures?

## Decisions

1. **Append-only event log.** `custody_events` accepts INSERT only, enforced by a database trigger. `asset_states` is a projection that is updated in the same transaction as each event, with `lastEventId` pointing to the event that produced it.
2. **One pure state machine.** It lives in `packages/shared`: `applyCommand(snapshot, command) → next state + event fields | rejection`. The API's `executeAssetCommand` is the only writer:
   - It locks the asset's state row (`SELECT … FOR UPDATE`).
   - It runs the state machine.
   - It inserts the event and updates the projection.

   NFC taps and web actions both go through it. The web uses `availableActions()` from the same module to decide which buttons to show.

3. **Idempotency.** Every tap carries an `idempotencyKey`, and web actions can send an `Idempotency-Key` header. A repeated key returns the original event (`replayed: true`) instead of acting twice. A key reused for a different asset gets a 409.
4. **Tap semantics.** A tap has no explicit intent; the asset's state decides it:

   | Asset state                  | Tapped by    | Result                             |
   | ---------------------------- | ------------ | ---------------------------------- |
   | Available                    | anyone       | Check-out                          |
   | In use                       | the holder   | Check-in                           |
   | In use                       | someone else | Handover (`TRANSFER`)              |
   | Faulty                       | the holder   | Check-in (stays faulty)            |
   | Faulty / in repair / retired | anyone else  | Rejected                           |
   | Tag tapped without a card    | anyone       | Information only, nothing recorded |

5. **Cross-venture use (resolves HANDOFF §14 open question 4).** When a tap checks out an item owned by another business, it is recorded as `CHECK_OUT`, with `forBusinessId` set to the person's home business. The state then shows `usingBusiness ≠ owner`, so cross-venture use is visible without any approval step. `LEND` is an explicit web action for a planned loan to another business. It requires a due date, and the state machine rejects lending to the owner. An approval workflow for loans can be added later without changing the log.
6. **Faults keep custody.** Reporting a fault doesn't take the item from its holder: they stay accountable until they hand it back. Sending for repair, marking repaired, moving and retiring all require that nobody holds the item.
7. **Check-in destination.** A tap check-in returns the item to its home bay when the reader is at the item's home site. Otherwise it goes to the reader's own location. A web check-in defaults to the home bay.

## Consequences

- The history of every item can be fully reconstructed, and corrections are visible as new events.
- Every custody rule is unit-tested without a database (`packages/shared/src/custody/state-machine.test.ts`).
- Two simultaneous taps on the same item cannot both succeed: the row lock serialises them, and the loser either gets a 409 or becomes a handover. An API test covers this.
