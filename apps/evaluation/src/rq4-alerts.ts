/**
 * RQ4 — do overdue-return and maintenance alerts reduce missed returns and late servicing?
 *
 * A seeded simulation over N days of the STTPS fleet, run twice per replication: with the
 * alert scheduler, and without it (today's spreadsheet process). Custody changes go through the
 * real state machine (`applyCommand`) and alerts come from the real rules the worker runs
 * (`evaluateAlerts`, `nextMaintenanceDue`). How people behave is a model with stated
 * assumptions (ASSUMPTIONS below, each overridable with --name value). The numbers are
 * simulated and must be reported as such.
 *
 *   pnpm --filter @fyp/evaluation rq4 [--days 90] [--reps 30] [--seed 1]
 */
import { ASSETS, ASSET_TYPES, PEOPLE } from '@fyp/db/seed-data';
import {
  applyCommand,
  evaluateAlerts,
  nextMaintenanceDue,
  type AlertInputs,
  type AssetSnapshot,
} from '@fyp/shared';
import { args, writeCsv, writeJson } from './lib/output';
import { createRng, type Rng } from './lib/prng';
import { meanCi, round } from './lib/stats';

const opts = args();
const num = (name: string, fallback: number) => Number(opts[name] ?? fallback);
/** Names a variant run (e.g. a sensitivity check) so it doesn't overwrite the main results. */
const LABEL = opts.label ? `-${opts.label}` : '';

/** Behaviour model. Defaults are plausible guesses to be checked with the businesses. */
const ASSUMPTIONS = {
  days: num('days', 90),
  reps: num('reps', 30),
  seed: num('seed', 1),
  /** Copies of each seeded asset, so the fleet is a realistic size (7 × 3 = 21). */
  scale: num('scale', 3),
  /** Chance an asset in store is taken out on a working morning. */
  useProbability: num('use-probability', 0.5),
  /** Loan length set at check-out (the API's DEFAULT_DUE_HOURS). */
  dueHours: num('due-hours', 12),
  /** Chance a borrower forgets to bring it back on time. */
  forgetProbability: num('forget-probability', 0.15),
  /** Mean extra hours before a forgotten item comes back by itself. */
  forgetMeanHours: num('forget-mean-hours', 36),
  /** With alerts: chance a manager follows up an overdue alert. */
  followUpProbability: num('follow-up-probability', 0.8),
  /** With alerts: mean hours from follow-up to return. */
  followUpMeanHours: num('follow-up-mean-hours', 3),
  /** Without alerts: overdue items are found at the weekly count (Monday 09:00). */
  weeklyCountHour: num('weekly-count-hour', 9),
  /** With alerts: mean days from a maintenance alert to the service. */
  serviceMeanDaysWithAlert: num('service-mean-days-with-alert', 2),
  /** Without alerts: chance someone remembers a service from the paper schedule, before it is due. */
  rememberProbability: num('remember-probability', 0.3),
  /** Without alerts: otherwise, mean days after the due date before someone notices. */
  unnoticedMeanDays: num('unnoticed-mean-days', 10),
  /** Days before the due date that the maintenance-due alert appears (plan lead time). */
  leadDays: num('lead-days', 7),
  /** Working hours, when people react to alerts. */
  workStartHour: 7,
  workEndHour: 19,
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const START = new Date('2027-01-04T00:00:00Z'); // a Monday
const HOME = { siteId: 'CENTRAL', locationId: null };

interface SimAsset {
  id: string;
  label: string;
  intervalDays: number;
  lastServicedAt: Date;
  state: AssetSnapshot;
  loan: { dueAt: Date; returnAt: Date; eventId: string } | null;
  serviceAt: Date | null;
}

interface Outcome {
  loans: number;
  lateReturns: number;
  overdueHours: number;
  servicesDue: number;
  servicesOnTime: number;
  serviceDaysLate: number;
  alertsRaised: number;
}

function simulate(withAlerts: boolean, rng: Rng): Outcome {
  const a = ASSUMPTIONS;
  const types = new Map<string, number>(ASSET_TYPES.map((t) => [t.code, t.serviceDays]));
  const fleet: SimAsset[] = [];
  for (let copy = 0; copy < a.scale; copy++) {
    for (const s of ASSETS) {
      const intervalDays = types.get(s.type)!;
      // Copies start at different points of their service cycle.
      const ago = copy === 0 ? s.lastServicedDaysAgo : rng.int(0, intervalDays - 1);
      fleet.push({
        id: `${s.type}${s.seq}-${copy}`,
        label: `${s.type}${s.seq}-${copy}`,
        intervalDays,
        lastServicedAt: new Date(START.getTime() - ago * DAY),
        state: {
          status: 'AVAILABLE',
          ownerBusinessId: s.owner,
          holderPersonId: null,
          usingBusinessId: null,
          siteId: 'CENTRAL',
          locationId: null,
          kitId: null,
          dueBackAt: null,
        },
        loan: null,
        serviceAt: null,
      });
    }
  }

  const out: Outcome = {
    loans: 0,
    lateReturns: 0,
    overdueHours: 0,
    servicesDue: 0,
    servicesOnTime: 0,
    serviceDaysLate: 0,
    alertsRaised: 0,
  };
  const handled = new Set<string>();
  let eventSeq = 0;
  const end = new Date(START.getTime() + a.days * DAY);
  const dueOf = (x: SimAsset) => nextMaintenanceDue(x.intervalDays, x.lastServicedAt, START)!;

  const apply = (x: SimAsset, command: Parameters<typeof applyCommand>[1]) => {
    const r = applyCommand(x.state, command);
    if (!r.ok) throw new Error(`simulation made an invalid move on ${x.id}: ${r.message}`);
    x.state = r.next;
  };

  for (let t = START.getTime(); t < end.getTime(); t += HOUR) {
    const now = new Date(t);
    const hour = now.getUTCHours();
    const weekday = now.getUTCDay(); // 0 = Sunday
    const working = weekday !== 0 && hour >= a.workStartHour && hour < a.workEndHour;

    // 1. Returns that happen this hour.
    for (const x of fleet) {
      if (x.loan && x.loan.returnAt.getTime() <= t) {
        const late = x.loan.returnAt.getTime() - x.loan.dueAt.getTime();
        if (late > 0) {
          out.lateReturns++;
          out.overdueHours += late / HOUR;
        }
        apply(x, { action: 'CHECK_IN', to: HOME });
        x.loan = null;
      }
    }

    // 2. Services, done when the asset is back in store.
    for (const x of fleet) {
      if (x.serviceAt && x.serviceAt.getTime() <= t && x.state.status === 'AVAILABLE' && working) {
        const due = dueOf(x);
        out.servicesDue++;
        if (t <= due.getTime()) out.servicesOnTime++;
        else out.serviceDaysLate += (t - due.getTime()) / DAY;
        x.lastServicedAt = now;
        x.serviceAt = null;
      }
    }

    // 3. Morning check-outs on working days.
    if (weekday !== 0 && hour === 8) {
      for (const x of fleet) {
        if (x.state.status !== 'AVAILABLE' || !rng.chance(a.useProbability)) continue;
        const person = rng.pick(PEOPLE);
        const dueAt = new Date(t + rng.int(0, 120) * 60_000 + a.dueHours * HOUR);
        apply(x, {
          action: 'CHECK_OUT',
          toPersonId: person.key,
          forBusinessId: person.home ?? x.state.ownerBusinessId,
          dueBackAt: dueAt,
          toSiteId: 'SITE',
        });
        const returnAt = rng.chance(a.forgetProbability)
          ? new Date(dueAt.getTime() + rng.exp(a.forgetMeanHours) * HOUR)
          : new Date(dueAt.getTime() - rng.next() * 2 * HOUR);
        x.loan = { dueAt, returnAt, eventId: `e${++eventSeq}` };
        out.loans++;
      }
    }

    if (withAlerts) {
      // 4a. The scheduler's rules, every hour; people act on new alerts in working hours.
      const inputs: AlertInputs = {
        overdue: fleet
          .filter((x) => x.loan)
          .map((x) => ({
            assetId: x.id,
            label: x.label,
            holderName: null,
            dueBackAt: x.loan!.dueAt,
            checkoutEventId: x.loan!.eventId,
          })),
        maintenance: fleet.map((x) => ({
          assetId: x.id,
          label: x.label,
          planId: 'plan',
          planName: 'service',
          leadDays: a.leadDays,
          nextDueAt: dueOf(x),
          intervalUses: null,
          usesSince: 0,
          lastRecordId: null,
        })),
        stock: [],
        faults: [],
        readers: [],
      };
      for (const alert of evaluateAlerts(inputs, now)) {
        if (handled.has(alert.dedupeKey) || !working) continue;
        handled.add(alert.dedupeKey);
        out.alertsRaised++;
        const x = fleet.find((f) => f.id === alert.assetId)!;
        if (alert.type === 'OVERDUE_RETURN' && x.loan && rng.chance(a.followUpProbability)) {
          const back = t + rng.exp(a.followUpMeanHours) * HOUR;
          if (back < x.loan.returnAt.getTime()) x.loan.returnAt = new Date(back);
        }
        if (
          (alert.type === 'MAINTENANCE_DUE' || alert.type === 'MAINTENANCE_OVERDUE') &&
          !x.serviceAt
        ) {
          x.serviceAt = new Date(t + rng.exp(a.serviceMeanDaysWithAlert) * DAY);
        }
      }
    } else {
      // 4b. Without alerts: overdue items turn up at the weekly count; services are noticed late.
      if (weekday === 1 && hour === a.weeklyCountHour) {
        for (const x of fleet) {
          if (x.loan && x.loan.dueAt.getTime() < t) {
            const back = t + rng.exp(4) * HOUR;
            if (back < x.loan.returnAt.getTime()) x.loan.returnAt = new Date(back);
          }
        }
      }
      for (const x of fleet) {
        const due = dueOf(x).getTime();
        // Decided once per cycle, when the service comes within the plan's lead time.
        if (!x.serviceAt && t >= due - a.leadDays * DAY) {
          x.serviceAt = rng.chance(a.rememberProbability)
            ? new Date(t + rng.next() * Math.max(0, due - t))
            : new Date(Math.max(t, due) + rng.exp(a.unnoticedMeanDays) * DAY);
        }
      }
    }
  }

  // Censoring at the end: loans still overdue and services still undone count as late so far.
  for (const x of fleet) {
    if (x.loan && x.loan.dueAt < end) {
      out.lateReturns++;
      out.overdueHours += (end.getTime() - x.loan.dueAt.getTime()) / HOUR;
    }
    const due = dueOf(x);
    if (due < end) {
      out.servicesDue++;
      out.serviceDaysLate += (end.getTime() - due.getTime()) / DAY;
    }
  }
  return out;
}

// ─── Replications ───
const rows: (string | number)[][] = [];
const arms = { with: [] as Outcome[], without: [] as Outcome[] };
for (let rep = 0; rep < ASSUMPTIONS.reps; rep++) {
  for (const arm of ['with', 'without'] as const) {
    // Same seed for both arms: the same borrowers forget in both worlds as far as paths allow.
    const o = simulate(arm === 'with', createRng(ASSUMPTIONS.seed * 1000 + rep));
    arms[arm].push(o);
    rows.push([
      rep,
      arm,
      o.loans,
      o.lateReturns,
      round(o.overdueHours, 2),
      o.servicesDue,
      o.servicesOnTime,
      round(o.serviceDaysLate, 2),
      o.alertsRaised,
    ]);
  }
}

const metrics = {
  overdueHoursPer100Loans: (o: Outcome) => (100 * o.overdueHours) / o.loans,
  lateReturnsPer100Loans: (o: Outcome) => (100 * o.lateReturns) / o.loans,
  servicesOnTimePercent: (o: Outcome) => (100 * o.servicesOnTime) / o.servicesDue,
  meanServiceDaysLate: (o: Outcome) => o.serviceDaysLate / o.servicesDue,
};
const describe = (xs: number[]) => {
  const ci = meanCi(xs);
  return { mean: round(ci.mean, 2), ci95: [round(ci.low, 2), round(ci.high, 2)] };
};
const results = Object.fromEntries(
  Object.entries(metrics).map(([name, f]) => {
    const w = arms.with.map(f);
    const wo = arms.without.map(f);
    return [
      name,
      {
        withAlerts: describe(w),
        withoutAlerts: describe(wo),
        difference: describe(w.map((x, i) => x - wo[i]!)),
      },
    ];
  }),
);

writeCsv(
  'rq4-replications.csv',
  [
    'replication',
    'arm',
    'loans',
    'late_returns',
    'overdue_hours',
    'services_due',
    'services_on_time',
    'service_days_late',
    'alerts_raised',
  ],
  rows,
);
const summary = {
  study: 'RQ4 alert effectiveness',
  variant: opts.label ?? 'main',
  data: 'SIMULATED. Real state machine and alert rules; human behaviour from the assumptions below. Not observed data.',
  assumptions: ASSUMPTIONS,
  fleetSize: ASSETS.length * ASSUMPTIONS.scale,
  results,
};
writeJson(`rq4-summary${LABEL}.json`, summary);
for (const [name, r] of Object.entries(results)) {
  console.log(
    `RQ4 ${name}: with ${r.withAlerts.mean}, without ${r.withoutAlerts.mean}, difference ${r.difference.mean} [${r.difference.ci95.join(', ')}]`,
  );
}
