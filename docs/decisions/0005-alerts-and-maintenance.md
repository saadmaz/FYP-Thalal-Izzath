# 0005: Alerts and maintenance

- **Status:** Accepted
- **Date:** 2026-12-22

## Context

HANDOFF §6.4 lists six alerts that a scheduler raises: overdue return, maintenance due, maintenance overdue, low stock, open fault and reader offline. The scheduler must be idempotent. Phase 6 must show that a simulated time jump produces the right alerts, with no duplicates.

## Decisions

1. **Rules are pure.** `evaluateAlerts(inputs, now, thresholds)` in `@fyp/shared` returns the alerts that should be open at `now`. The worker gathers the inputs from the database. The rules can therefore be unit-tested and replayed at any time.
2. **Reconcile by dedupe key** (unique per organisation):
   - A new key creates an alert.
   - A key whose alert is resolved reopens it.
   - A change in wording or severity updates the alert in place.
   - An open alert whose key is no longer wanted is resolved.
     Running a scan twice with the same inputs changes nothing.
3. **Keys follow the occurrence:**
   - `overdue:{asset}:{checkoutEvent}`: a new checkout makes a new alert.
   - `maint:{asset}:{plan}:{dueDate}`: due and overdue share a key, so the alert escalates rather than duplicating.
   - `stock:{item}`, `fault:{fault}`, `reader:{reader}`.
4. **Low stock is per item**, not per location as first sketched in §6.4. It uses the same total and `stockStatus` rule as the dashboard (ADR 0004).
5. **People acknowledge alerts; nobody resolves them by hand.** An alert resolves itself once its cause is fixed. A manual "resolve" would be reopened at the next scan while the cause remains. An acknowledged alert goes back to OPEN only if its severity rises.
6. **Severity:**
   - Overdue: WARNING, then CRITICAL after 24 h.
   - Maintenance: INFO when due, WARNING when overdue.
   - Stock: WARNING when low, CRITICAL when empty.
   - Faults open for more than 24 h, and readers silent for more than 10 min: WARNING.
     The thresholds are environment settings of the worker.
7. **Maintenance due dates:**
   - Next due = the last DONE record for the plan (or an ad hoc record with no plan) + `intervalDays`. Without a record, the count starts from when the asset was registered.
   - Usage-based plans (`intervalUses`) count CHECK_OUT, LEND and KIT_OUT events since the last service.
   - The API due list and the worker share `planApplies`, `lastServiceFor`, `nextMaintenanceDue` and `maintenanceState`.
8. **Faults have a lifecycle.** FAULT_REPORTED opens a `FaultReport` with the note, in the custody transaction. REPAIRED or RETIRED closes it.
9. **Recording a service** resolves that asset's maintenance alerts straight away, so the dashboard doesn't wait for the next scan.
10. **Time travel for evaluation.** `pnpm alerts:scan --now <ISO time>` runs one pass at a simulated time. The worker runs the same pass every minute (`ALERTS_CRON`).

## Consequences

- Alert changes are published as `alert.changed` through the existing realtime channel.
- In development, the worker running against real time resolves alerts created by a simulated run in the future. Reseed before a demo.
