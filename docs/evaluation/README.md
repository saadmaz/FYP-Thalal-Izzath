# Evaluation

How the research questions (HANDOFF §2, §11) are measured, and where the numbers are. Current results: [results.md](results.md).

| Measure                     | RQ  | How                                                                                             | Kind of data     | Status             |
| --------------------------- | --- | ----------------------------------------------------------------------------------------------- | ---------------- | ------------------ |
| Model correctness           | RQ1 | `pnpm eval:rq1`: scenarios, concurrency and a random walk on the real API                       | Seeded, scripted | Done               |
| Tap → dashboard latency     | RQ2 | `pnpm eval:rq2`, on localhost now; LAN and 4G with `--api-url`                                  | Measured         | Localhost done     |
| Read success rate           | RQ2 | 200+ real taps logged in `data/read-rate.csv` ([protocol](protocol.md#1-read-success-rate-rq2)) | Field study      | Needs hardware     |
| Cost                        | RQ2 | Bill of materials in `data/bom.csv`                                                             | Receipts         | Needs purchases    |
| Locate-task time and errors | RQ3 | Timed tasks, spreadsheet vs system, in `data/locate-tasks.csv`                                  | User study       | Needs participants |
| Inventory accuracy          | RQ3 | Physical count vs system in `data/inventory-audit.csv`                                          | Field audit      | Needs a site       |
| Alert effectiveness         | RQ4 | `pnpm eval:rq4`: simulation, with vs without alerts                                             | **Simulated**    | Done               |
| Usability                   | —   | SUS questionnaire in `data/sus.csv`                                                             | User study       | Needs participants |

`pnpm eval:studies` analyses the sheets in `data/` and writes `results/studies-summary.json`. An empty sheet is reported as "no data yet". Nothing is ever filled in for it.

## Running

The RQ1 and RQ2 scripts empty and reseed a **scratch database**: `EVAL_DATABASE_URL`, or the test database (`TEST_DATABASE_URL`) if that isn't set. They refuse to run against `DATABASE_URL`. Postgres must be up (`pnpm db:up`).

```bash
pnpm eval:rq1                 # --ops 2000 --seed 7
pnpm eval:rq2                 # --taps 200 (localhost, in process)
pnpm eval:rq2 --api-url http://<server>:4000 --email <login> --password <pw> \
  --reader-key <key> --card <card UID> --tag <tag UID> --label lan   # or --label 4g
pnpm eval:rq4                 # --days 90 --reps 30 --seed 1; any assumption can be overridden
pnpm eval:rq4 --follow-up-probability 0.5 --label pessimistic        # a sensitivity run
pnpm eval:studies
```

Every run is reproducible from its seed. Each script writes CSV (raw) and JSON (summary) to `results/`, and the summary says what kind of data it is.

## Layout

- `results/`: output of the scripts, committed with the method that produced it.
- `data/`: sheets filled in by hand during the field and user studies (header rows only until then).
- `protocol.md`: how to run each study with people or hardware, including the SUS form.
- `results.md`: the write-up of the current numbers.
- Code: `apps/evaluation/`.
