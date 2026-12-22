# 0004: Kits and stock movements

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

In the prototype, crates ("buckets") caused three of the known defects (HANDOFF §5.2):

- **#4:** "Check in all" matched items by holder name, but dispatch had stored the project name. Some items stayed out.
- **#5:** Confirming a crate out emptied its item list, so a return could not be itemised.
- **#8:** Stock status used different thresholds in different screens.

Phase 5 rebuilds crates and consumable stock on the event log.

## Decisions

1. **Kit lines are a packing list, not custody.**
   - Adding or removing a line records no custody event.
   - An asset can sit in one kit at a time (unique `kit_lines.assetId`).
   - Lines can only change while the kit is `READY`.
2. **KIT_OUT and KIT_IN are state-machine transitions.**
   - KIT_OUT: `AVAILABLE → IN_USE`. Holder = kit lead, `kitId` = kit. Lead and business default to the kit's own.
   - KIT_IN: back to the home bay. A fault reported while out stays `FAULTY` when the kit returns.
   - While an asset is out in a kit, every single-asset action except FAULT_REPORTED is rejected (`IN_KIT`), and a reader tap shows that. A kit is never split by accident.
3. **All or nothing.** Sending out or returning a kit is one transaction:
   - Lock the kit row.
   - Run each asset through the same in-transaction custody function as taps and web actions.
   - Issue the stock.
   - Update the kit.
     If one asset is unavailable or stock runs short, nothing changes, and the error names the item that blocked it.
4. **Lines are kept** after out and in (fixes #5). A crate can be reused, and the audit log can show what went out in it.
5. **Return by kit id** (fixes #4). KIT_IN finds assets by `asset_states.kitId = kit`, not by holder, name or line. Every asset that went out with the kit comes back, even if the lead has changed.
6. **Consumables are issued when the kit goes out.**
   - Stock is drawn from the fullest locations first.
   - At return, unused quantities can be received back, up to what was issued on this trip, to the location most of it came from.
   - The rest counts as used.
7. **Stock movements** (`ISSUE`, `RECEIVE`, `ADJUST`):
   - Each one changes one `stock_levels` row and appends an event in the same transaction.
   - ISSUE is a conditional decrement (`qty >= n`), so stock can never go negative, even under concurrent requests.
   - ADJUST records a count. It stores the signed difference, and records nothing when the count matches.
8. **One stock status rule** (fixes #8): `stockStatus(qty, reorderLevel)` in `@fyp/shared`. It is used by the API, the dashboard and, from Phase 6, the low-stock alert job. An item's status uses its total across locations.
9. **Idempotency for multi-event requests.** A kit request writes several events. Each one gets the key `<Idempotency-Key>#<part>`, and a retry with the same key replays the first result.
10. **Dispatch** (open question 7) is a stock ISSUE with a destination site and person. A printable dispatch note is left for a later phase.

## Consequences

- `kits.outAt` and `kits.dueBackAt` are projections, set while the kit is out, so a crate with only consumables still has a due time. The events remain the record.
- Drag-and-drop uses the native HTML5 API, so no new library is needed. A picker in the crate dialog gives keyboard and touch users the same function.
