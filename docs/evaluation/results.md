# Evaluation results

- **Status:** RQ1, RQ2 latency (localhost) and RQ4 (simulated) done. The field and user studies are still to run.
- **Date:** 2026-12-22.
- **Kind of data:** each section says where its numbers come from. Nothing here is live operational data.

## RQ1: Can owner, holder and location be kept apart without duplicate or conflicting states?

**Data:** the seeded STTPS scenario plus a seeded random walk on a scratch database, run through the real API. Seed 7, 2,000 operations (`results/rq1-*`).

**Result: 0 inconsistent states.**

| Check                                                                                                                                  | Result                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Scripted scenarios of §11 (lend STOPWASH → TANK SUDDA, handover, fault mid-loan, return at another site, repair)                       | 14 / 14 steps as expected                                                                       |
| 5 simultaneous check-outs of one asset (4 rounds)                                                                                      | exactly 1 accepted, 4 refused, 1 event, every round                                             |
| 5 simultaneous copies of one tap, same idempotency key (4 rounds)                                                                      | exactly 1 event, every round                                                                    |
| Random walk: 2,007 operations (511 reader taps, 845 web actions, 420 stock movements, 231 kit operations); 1,135 accepted, 872 refused | 0 refused-but-changed, 0 accepted-but-unrecorded, 0 invariant violations                        |
| Kits in the walk: 3 kits built from random assets and stock, 23 sent out, 22 returned (some with unused stock)                         | every kit out took all its assets with it, every return released them; event counts as reported |
| Every asset rebuilt from its event log (1,293 events) and compared with its stored state                                               | 8 / 8 identical; every event a valid transition                                                 |
| Stored state points at the asset's latest event                                                                                        | 8 / 8                                                                                           |
| Every stock level equals its starting level plus the movements since, kit issues and returns included                                  | all levels match; none negative                                                                 |

The refusals are the system working as designed:

- actions the current state doesn't allow (for example, lending to the owner's own business, or taking a faulty asset);
- stock issues larger than the quantity on hand;
- taps that only report information;
- kit operations the kit's state doesn't allow: adding an asset that is already in a kit or retired, changing or sending out a kit that is out, sending out a kit whose assets aren't all in store, returning more stock than went out. `rq1-summary.json` lists them by error code.

Kit checks after every kit operation and at the end: a kit that is ready holds no assets, and an asset in a kit is in use or faulty. Before about 70 % of kit outs, the walk first brings the kit's assets back to store (`kit prep` rows), as staff would before packing; otherwise most kit outs would be refused because the assets are out.

The owner business never changed through any custody operation. Holder and using business were set and cleared only by the transitions that own them, which is the separation RQ1 asks about.

**Limits:**

- One asset was retired early in the walk. It then ran on the remaining seven plus stock.
- Five kits were checked at the end: the three from the walk and two left in the scratch database by the API tests.
- The replay uses the same state machine as the system, so it shows that the stored state always matches the log and that the log only holds valid transitions. It does not show the transition rules are the right business rules; the scenario checks address that.

## RQ2: Tap → dashboard latency

**Data:** 200 scripted taps of one card and tag, at 100–400 ms intervals. Client, API and database ran on one development machine (localhost), so network delay is excluded (`results/rq2-latency-localhost.*`).

| Interval (ms)                                          | mean | p50  | p95  | max   |
| ------------------------------------------------------ | ---- | ---- | ---- | ----- |
| Tap → reader gets its answer                           | 57.8 | 55.2 | 78.4 | 129.2 |
| Tap → dashboard stream delivers the change             | 58.0 | 55.4 | 78.7 | 132.1 |
| Tap → dashboard has refetched the new state ("screen") | 72.9 | 69.2 | 96.7 | 189.0 |

The p95 is 97 ms against a 2,000 ms target, with no change notifications lost. The push arrives almost together with the HTTP response, because Postgres delivers the notification as soon as the transaction commits.

**Still to do:** runs over the shop LAN and 4G with `--api-url` (protocol §2). These will add network round trips. The design leaves about 1.9 s of headroom for them.

## RQ2: Read success rate and cost

**Not yet measured.** These need the ACR122U, the NTAG stickers and the purchase receipts (protocol §1 and §3, docs/hardware.md). `pnpm eval:studies` currently reports "no data yet" for both.

## RQ3: Locate-task time, errors and inventory accuracy

**Not yet measured.** These need participants and a site (protocol §4 and §5).

## RQ4: Do overdue and maintenance alerts reduce missed returns and late servicing?

**Data: SIMULATED.**

- **Real code:** custody moves go through the real state machine, and alerts come from the real rules the worker runs.
- **Assumed:** how people behave (`results/rq4-summary.json`, `assumptions`).
- **Setup:** 21 assets (the seeded fleet × 3), 90 days, 30 replications per arm, seed 1, about 780 loans per run.

**Main assumptions:**

- Half the equipment in store goes out each working morning on 12 h loans.
- 15 % of borrowers forget; a forgotten item comes back after a mean of 36 h on its own.
- With alerts, a manager follows up 80 % of overdue alerts, and the item is back after a mean of 3 h. A maintenance alert (7 days' lead) gets the service done after a mean of 2 days.
- Without alerts, overdue items are found at a weekly Monday count. 30 % of services are remembered from the paper schedule before they are due; the rest are noticed a mean of 10 days late.

| Measure (mean, 95 % CI)        | With alerts          | Without alerts       | Difference                      |
| ------------------------------ | -------------------- | -------------------- | ------------------------------- |
| Overdue hours per 100 loans    | 247.3 [238.8, 255.7] | 452.9 [430.0, 475.7] | −205.6 [−226.3, −184.8] (−45 %) |
| Late returns per 100 loans     | 14.9 [14.5, 15.3]    | 14.9 [14.4, 15.4]    | 0.0 [−0.3, 0.3]                 |
| Services done on time          | 90.1 % [88.3, 92.0]  | 25.4 % [22.1, 28.7]  | +64.7 points [61.2, 68.3]       |
| Mean days late per service due | 0.6 [0.5, 0.6]       | 7.3 [6.7, 8.0]       | −6.8 [−7.4, −6.2]               |

**Sensitivity, pessimistic assumptions** (`results/rq4-summary-pessimistic.json`): managers follow up only half the alerts and take a mean of 12 h; services take a mean of 7 days after an alert; half of services are remembered without alerts.

| Measure                     | With alerts | Without alerts | Difference           |
| --------------------------- | ----------- | -------------- | -------------------- |
| Overdue hours per 100 loans | 386.7       | 454.4          | −67.8 [−82.4, −53.2] |
| Services done on time       | 54.5 %      | 44.5 %         | +10.0 [4.6, 15.3]    |
| Mean days late per service  | 3.4         | 5.3            | −1.9 [−2.5, −1.3]    |

**Reading:**

- In this model, alerts don't change how many returns are late: forgetting happens either way. They shorten how long an item stays out late, and they bring services forward to before the due date.
- The direction holds under the pessimistic assumptions. The size depends heavily on how reliably people act on alerts, so the assumptions should be checked with the businesses.
- These are not observed effects. A pilot that logs real alerts and responses would replace the assumptions with measured rates.

## Usability (SUS)

**Not yet measured.** The form is in protocol §6; the target is ≥ 68.
