/**
 * Analyses the studies that need people and hardware (HANDOFF §11): read success rate and cost
 * (RQ2), locate-task time and inventory accuracy (RQ3), and SUS. Reads the data sheets in
 * docs/evaluation/data/ (filled in during the sessions; see docs/evaluation/protocol.md) and
 * writes docs/evaluation/results/studies-summary.json. An empty sheet is reported as
 * "no data yet": nothing is ever filled in for it.
 *
 *   pnpm --filter @fyp/evaluation studies
 */
import { existsSync, readFileSync } from 'node:fs';
import { readCsvRecords } from './lib/csv';
import { DATA_DIR, writeJson } from './lib/output';
import { mean, meanCi, round, susScore, wilson } from './lib/stats';

const sheet = (name: string) =>
  existsSync(DATA_DIR + name) ? readCsvRecords(readFileSync(DATA_DIR + name, 'utf8')) : [];
const yes = (v: string | undefined) => ['yes', 'y', 'true', '1'].includes((v ?? '').toLowerCase());
const pct = (x: number) => round(100 * x, 1);
const NO_DATA = 'no data yet';

// ─── RQ2: read success rate ───
function readRate() {
  const rows = sheet('read-rate.csv');
  if (!rows.length) return NO_DATA;
  const byType = Map.groupBy(rows, (r) => r.tag_type || 'unspecified');
  const rate = (rs: Record<string, string>[]) => {
    const w = wilson(rs.filter((r) => yes(r.first_tap_success)).length, rs.length);
    return {
      taps: rs.length,
      firstTapSuccessPercent: pct(w.rate),
      ci95: [pct(w.low), pct(w.high)],
    };
  };
  const overall = rate(rows);
  return {
    overall,
    byTagType: Object.fromEntries([...byType].map(([k, rs]) => [k, rate(rs)])),
    meanAttempts: round(mean(rows.map((r) => Number(r.attempts || 1))), 2),
    target: '≥ 98 % first-tap success over 200+ taps',
    meetsTarget: overall.taps >= 200 && overall.firstTapSuccessPercent >= 98,
  };
}

// ─── RQ2: cost ───
function cost() {
  const rows = sheet('bom.csv');
  if (!rows.length) return NO_DATA;
  const total = (category: string) =>
    rows
      .filter((r) => r.category === category)
      .reduce((s, r) => s + Number(r.unit_cost_lkr || 0) * Number(r.quantity || 1), 0);
  const perUnit = (category: string) => {
    const rs = rows.filter((r) => r.category === category);
    const qty = rs.reduce((s, r) => s + Number(r.quantity || 1), 0);
    return qty ? round(total(category) / qty, 2) : null;
  };
  return {
    perTagLkr: perUnit('tag'),
    perStaffCardLkr: perUnit('card'),
    perReaderPointLkr: round(total('reader-point'), 2),
    monthlyHostingLkr: round(total('hosting-month'), 2),
    note: 'categories: tag, card, reader-point (everything one fixed tap point needs), hosting-month',
  };
}

// ─── RQ3: locate-task time (within-subjects, spreadsheet vs system) ───
function locateTasks() {
  const rows = sheet('locate-tasks.csv');
  if (!rows.length) return NO_DATA;
  const byMethod = (m: string) => rows.filter((r) => r.method === m);
  const describe = (rs: Record<string, string>[]) => {
    const ci = meanCi(rs.map((r) => Number(r.seconds)));
    return {
      tasks: rs.length,
      meanSeconds: round(ci.mean, 1),
      ci95: [round(ci.low, 1), round(ci.high, 1)],
      errorPercent: pct(rs.filter((r) => !yes(r.correct)).length / rs.length),
    };
  };
  // Paired by participant: their mean time with each method.
  const participants = [...new Set(rows.map((r) => r.participant))];
  const diffs = participants
    .map((p) => {
      const s = rows.filter((r) => r.participant === p && r.method === 'spreadsheet');
      const y = rows.filter((r) => r.participant === p && r.method === 'system');
      return s.length && y.length
        ? mean(y.map((r) => Number(r.seconds))) - mean(s.map((r) => Number(r.seconds)))
        : null;
    })
    .filter((d): d is number => d !== null);
  const d = meanCi(diffs);
  return {
    participants: participants.length,
    spreadsheet: describe(byMethod('spreadsheet')),
    system: describe(byMethod('system')),
    pairedDifferenceSeconds: {
      n: diffs.length,
      mean: round(d.mean, 1),
      ci95: [round(d.low, 1), round(d.high, 1)],
      note: 'system minus spreadsheet; negative means faster with the system',
    },
  };
}

// ─── RQ3: inventory accuracy ───
function inventory() {
  const rows = sheet('inventory-audit.csv');
  if (!rows.length) return NO_DATA;
  const wrong = rows.filter(
    (r) =>
      (r.system_location || '') !== (r.counted_location || '') ||
      (r.system_qty || '') !== (r.counted_qty || ''),
  );
  return {
    itemsChecked: rows.length,
    discrepancies: wrong.length,
    discrepancyPercent: pct(wrong.length / rows.length),
    examples: wrong.slice(0, 10).map((r) => r.code),
  };
}

// ─── Usability: SUS ───
function sus() {
  const rows = sheet('sus.csv');
  if (!rows.length) return NO_DATA;
  const scores = rows.map((r) => ({
    participant: r.participant,
    role: r.role,
    score: susScore(Array.from({ length: 10 }, (_, i) => Number(r[`q${i + 1}`]))),
  }));
  const ci = meanCi(scores.map((s) => s.score));
  return {
    participants: scores.length,
    meanScore: round(ci.mean, 1),
    ci95: [round(ci.low, 1), round(ci.high, 1)],
    scores,
    target: 'SUS ≥ 68 (above average)',
    meetsTarget: ci.mean >= 68,
  };
}

const summary = {
  study: 'Human and hardware studies (RQ2 read rate and cost, RQ3, SUS)',
  data: 'Entered by hand from study sessions in docs/evaluation/data/.',
  readRate: readRate(),
  cost: cost(),
  locateTasks: locateTasks(),
  inventory: inventory(),
  sus: sus(),
};
writeJson('studies-summary.json', summary);
for (const [k, v] of Object.entries(summary)) {
  if (k === 'study' || k === 'data') continue;
  console.log(`${k}: ${v === NO_DATA ? NO_DATA : JSON.stringify(v)}`);
}
