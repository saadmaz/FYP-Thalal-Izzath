# Study protocols

These are the parts of the evaluation that need people or hardware. Record every session in the sheets in `data/`, then run `pnpm eval:studies`.

**Before any session with people:**

- Get the approval your university requires for studies with human participants.
- Give each participant an information sheet and get written consent.
- Record participants only by a code (P01, P02, …), never by name.
- Don't record anything about customers.
- Run sessions against a demo organisation, or with the business's agreement. Say in the write-up which one.

## 1. Read success rate (RQ2)

**Goal:** ≥ 98 % first-tap success over 200+ taps.

- **Tags:** at least 20 enrolled tags (docs/hardware.md), including on-metal tags on metal bodies, plus staff cards.
- **Readers:** the ACR122U at the rack and, if used, an Android phone.
- **Procedure:** tap each tag ten or more times in the normal way, spread over a few days and different people. A first-tap success means the agent or phone reported the tag on the first try without repositioning.
- **Sheet:** one row per tap in `read-rate.csv`.
  - `tag_type`: plastic, on-metal, card or phone-plastic.
  - `reader`: acr122u or phone.
  - `mounted_on`: plastic, metal or painted.
  - `first_tap_success`: yes or no.
  - `attempts`: how many tries until it read.
  - `notes`.

## 2. Latency over a real network (RQ2)

**Goal:** p95 of tap → dashboard under 2 s.

Run the API on the server used for the pilot. From a laptop on the shop LAN, then on a phone hotspot (4G), run:

```bash
pnpm eval:rq2 --api-url http://<server>:4000 --email <login> --password <pw> \
  --reader-key <key> --card <UID> --tag <UID> --taps 200 --label lan
```

Use `--label 4g` for the hotspot run. Use a card and tag reserved for testing: the script checks the asset out and in repeatedly. Results go to `results/rq2-latency-<label>.*`.

## 3. Cost (RQ2)

List every purchase in `bom.csv`, with prices in LKR from receipts or the supplier page on the purchase date.

| category        | what                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| `tag`           | stickers (normal and on-metal), one row per pack                                                                  |
| `card`          | staff cards                                                                                                       |
| `reader-point`  | everything one fixed tap point needs: reader, cable, mini PC or Raspberry Pi with power supply and SD card, mount |
| `hosting-month` | monthly server, database and domain cost                                                                          |

## 4. Locate tasks (RQ3)

**Design:** within-subjects. Each participant uses both methods, the current spreadsheet and the system. Alternate which comes first (P01 spreadsheet first, P02 system first, …) to balance learning effects.

**Tasks** (use the same set in both conditions, with the items shuffled):

1. Where is _[asset]_ right now?
2. Who has _[asset]_?
3. Which equipment is with TANK SUDDA today?
4. Is anything overdue? Name one item.
5. When was _[asset]_ last serviced?

**Procedure:** read the task aloud, start the stopwatch, and stop when the participant gives an answer. Check the answer against the physical truth, prepared just before the session.

**Sheet:** `locate-tasks.csv`.

- `participant`.
- `task`: 1–5.
- `method`: spreadsheet or system.
- `order`: 1 if that method came first.
- `seconds`.
- `correct`: yes or no.

## 5. Inventory accuracy (RQ3)

After a week of use, count everything at the hub and in the vans. For each asset and stock item, write a row in `inventory-audit.csv`:

- `code`;
- what the system says (`system_location` as `SITE:path` or holder, and `system_qty`);
- what was counted (`counted_location`, `counted_qty`).

Do the same for the spreadsheet beforehand if it is still kept, so the two can be compared.

## 6. Usability (SUS)

After the locate tasks, each participant answers the ten statements below from 1 (strongly disagree) to 5 (strongly agree). Enter the answers as `q1`–`q10` in `sus.csv`, with a `role` (staff, lead, manager, owner).

1. I think that I would like to use this system frequently.
2. I found the system unnecessarily complex.
3. I thought the system was easy to use.
4. I think that I would need the support of a technical person to be able to use this system.
5. I found the various functions in this system were well integrated.
6. I thought there was too much inconsistency in this system.
7. I would imagine that most people would learn to use this system very quickly.
8. I found the system very cumbersome to use.
9. I felt very confident using the system.
10. I needed to learn a lot of things before I could get going with this system.

The System Usability Scale is from J. Brooke (1996), "SUS: a quick and dirty usability scale", and is free to use with attribution. The score is computed by `pnpm eval:studies`. The target is ≥ 68.
