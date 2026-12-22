/**
 * RQ1 — model correctness. Can owner business, holder and location be kept apart without
 * duplicate or conflicting states?
 *
 * Runs against the real API (in process) on a freshly seeded scratch database:
 *  1. the scripted scenarios of HANDOFF §11, with the expected owner/holder/location after
 *     every step;
 *  2. concurrent conflicting requests (several check-outs of one asset at once, and duplicate
 *     taps that share an idempotency key);
 *  3. a seeded random walk of web actions, reader taps, stock movements and kits, about a fifth of
 *     them deliberately invalid.
 * After every operation the touched asset is checked; at the end every asset is rebuilt from
 * its event log and compared with the stored state, and every stock level with its movements.
 *
 *   pnpm --filter @fyp/evaluation rq1 [--ops 2000] [--seed 7]
 */
import type { Db } from '@fyp/db';
import { availableActions, type AssetAction, type AssetSnapshot } from '@fyp/shared';
import { createRng } from './lib/prng';
import { args, writeCsv, writeJson } from './lib/output';
import { differences, invariantViolations, replay } from './lib/replay';
import { readerAuth, startSystem } from './lib/system';

const opts = args();
const OPS = Number(opts.ops ?? 2000);
const SEED = Number(opts.seed ?? 7);
const rng = createRng(SEED);

const sys = await startSystem();
const { app, db, cookie } = sys;
const web = (url: string, payload?: object, method: 'POST' | 'GET' = 'POST') =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
const tap = (cardUid: string | undefined, tagUid: string, idempotencyKey = crypto.randomUUID()) =>
  app.inject({
    method: 'POST',
    url: '/v1/taps',
    headers: readerAuth,
    payload: { cardUid, tagUid, idempotencyKey },
  });

// ─── Reference data ───
const [businesses, sites, locations, people, cards, readerRow] = await Promise.all([
  db.business.findMany(),
  db.site.findMany(),
  db.storageLocation.findMany({ include: { site: true } }),
  db.person.findMany({ where: { active: true } }),
  db.credential.findMany({ where: { active: true }, include: { person: true } }),
  db.reader.findFirstOrThrow(),
]);
const biz = (code: string) => businesses.find((b) => b.code === code)!.id;
const site = (code: string) => sites.find((s) => s.code === code)!.id;
const card = (name: string) => cards.find((c) => c.person.displayName.startsWith(name))!;
const bay = locations.find((l) => l.site.code === 'CENTRAL' && l.kind === 'BAY')!;

async function snapshot(assetId: string) {
  const s = await db.assetState.findUniqueOrThrow({ where: { assetId } });
  return s;
}

// ─── 1. Scripted scenarios ───
// The seed has no STOPWASH-owned equipment, so the scenarios register one through the import.
const registration = await web('/v1/import/assets', {
  format: 'csv',
  commit: true,
  content: Buffer.from(
    `code,name,type,owner,home_bay\nEVALWPM001,Outlet pressure washer,WPM,STOPWASH,CENTRAL:${bay.path}\n`,
  ).toString('base64'),
});
if (registration.json().committed !== true)
  throw new Error(`registration failed: ${registration.body}`);
const washer = await db.asset.findFirstOrThrow({
  where: { equipmentCode: 'EVALWPM001' },
  include: { tags: true },
});
await web(`/v1/assets/${washer.id}/tags`, { uid: '04E0A1000000E1' });
const washerTag = '04E0A1000000E1';

interface Check {
  scenario: string;
  step: string;
  expected: string;
  actual: string;
  pass: boolean;
}
const checks: Check[] = [];
async function expectState(
  scenario: string,
  step: string,
  expected: Partial<
    Record<'status' | 'holderPersonId' | 'usingBusinessId' | 'siteId', string | null>
  >,
  extra?: () => Promise<[string, string, boolean]>,
) {
  const s = await snapshot(washer.id);
  const owner = (await db.asset.findUniqueOrThrow({ where: { id: washer.id } })).ownerBusinessId;
  const want = { ...expected, ownerBusinessId: biz('STOPWASH') };
  const got: Record<string, unknown> = { ...s, ownerBusinessId: owner };
  const bad = Object.entries(want).filter(([k, v]) => got[k] !== v);
  const violations = invariantViolations(s);
  checks.push({
    scenario,
    step,
    expected: Object.entries(want)
      .map(([k, v]) => `${k}=${label(v)}`)
      .join('; '),
    actual: Object.keys(want)
      .map((k) => `${k}=${label((got[k] as string | null) ?? null)}`)
      .join('; '),
    pass: bad.length === 0 && violations.length === 0,
  });
  if (extra) {
    const [exp, act, pass] = await extra();
    checks.push({ scenario, step: `${step} (side effect)`, expected: exp, actual: act, pass });
  }
}
const names = new Map<string, string>([
  ...businesses.map((b) => [b.id, b.code] as [string, string]),
  ...sites.map((s) => [s.id, s.code] as [string, string]),
  ...people.map((p) => [p.id, p.displayName] as [string, string]),
]);
const label = (v: string | null | undefined) => (v ? (names.get(v) ?? v) : '—');
const action = (body: object) => web(`/v1/assets/${washer.id}/actions`, body);
const due = () => new Date(Date.now() + 8 * 3_600_000).toISOString();
const nimal = card('Nimal');
const sanjeewa = card('Sanjeewa');

{
  const s = 'Lend STOPWASH → TANK SUDDA, return at a different site';
  await action({
    action: 'LEND',
    toPersonId: nimal.personId,
    forBusinessId: biz('TANK_SUDDA'),
    dueBackAt: due(),
    toSiteId: site('VAN1'),
  });
  await expectState(s, 'lent to Nimal for TANK SUDDA', {
    status: 'IN_USE',
    holderPersonId: nimal.personId,
    usingBusinessId: biz('TANK_SUDDA'),
    siteId: site('VAN1'),
  });
  await action({ action: 'RETURN_LEND', to: { siteId: site('KATUBEDDA') } });
  await expectState(s, 'returned at the Katubedda outlet', {
    status: 'AVAILABLE',
    holderPersonId: null,
    usingBusinessId: null,
    siteId: site('KATUBEDDA'),
  });
  await action({ action: 'MOVE_LOCATION', to: { siteId: site('CENTRAL'), locationId: bay.id } });
  await expectState(s, 'moved back to its home bay', {
    status: 'AVAILABLE',
    siteId: site('CENTRAL'),
  });
}
{
  const s = 'Handover between technicians (reader taps)';
  await tap(nimal.uid, washerTag);
  await expectState(s, 'Nimal taps card + tag: checked out', {
    status: 'IN_USE',
    holderPersonId: nimal.personId,
    usingBusinessId: biz('TANK_SUDDA'),
  });
  await tap(sanjeewa.uid, washerTag);
  await expectState(s, 'Sanjeewa taps: handed over, still for TANK SUDDA', {
    status: 'IN_USE',
    holderPersonId: sanjeewa.personId,
    usingBusinessId: biz('TANK_SUDDA'),
  });
  await tap(nimal.uid, washerTag);
  await expectState(s, 'Nimal taps again: handed back to Nimal', {
    status: 'IN_USE',
    holderPersonId: nimal.personId,
  });
  await tap(nimal.uid, washerTag);
  await expectState(s, 'holder taps: checked in at the rack', {
    status: 'AVAILABLE',
    holderPersonId: null,
    usingBusinessId: null,
    siteId: readerRow.siteId,
  });
}
{
  const s = 'Fault mid-loan, return elsewhere, repair';
  await action({
    action: 'LEND',
    toPersonId: nimal.personId,
    forBusinessId: biz('TANK_SUDDA'),
    dueBackAt: due(),
  });
  await action({ action: 'FAULT_REPORTED', note: 'Pump loses pressure' });
  await expectState(
    s,
    'fault reported while on loan',
    { status: 'FAULTY', usingBusinessId: biz('TANK_SUDDA') },
    async () => {
      const open = await db.faultReport.count({ where: { assetId: washer.id, resolvedAt: null } });
      return ['1 open fault report', `${open} open fault report(s)`, open === 1];
    },
  );
  await action({ action: 'CHECK_IN', to: { siteId: site('KATUBEDDA') } });
  await expectState(s, 'handed back at the outlet, still faulty', {
    status: 'FAULTY',
    holderPersonId: null,
    usingBusinessId: null,
    siteId: site('KATUBEDDA'),
  });
  const taken = await tap(sanjeewa.uid, washerTag);
  checks.push({
    scenario: s,
    step: 'someone tries to take the faulty washer',
    expected: 'REJECTED',
    actual: taken.json().outcome,
    pass: taken.json().outcome === 'REJECTED',
  });
  await action({ action: 'SENT_FOR_REPAIR' });
  await expectState(s, 'sent for repair', { status: 'IN_REPAIR' });
  await action({ action: 'REPAIRED', to: { siteId: site('CENTRAL'), locationId: bay.id } });
  await expectState(
    s,
    'repaired and back at its bay',
    { status: 'AVAILABLE', siteId: site('CENTRAL') },
    async () => {
      const open = await db.faultReport.count({ where: { assetId: washer.id, resolvedAt: null } });
      return ['fault report closed', `${open} open`, open === 0];
    },
  );
}

// ─── 2. Concurrent conflicting requests ───
const concurrency: { test: string; round: number; outcome: string; pass: boolean }[] = [];
{
  const available = await db.assetState.findMany({
    where: { status: 'AVAILABLE', kitId: null },
    take: 4,
  });
  for (const [round, s] of available.entries()) {
    const who = people.slice(0, 5);
    const results = await Promise.all(
      who.map((p) =>
        web(`/v1/assets/${s.assetId}/actions`, {
          action: 'CHECK_OUT',
          toPersonId: p.id,
          dueBackAt: due(),
        }),
      ),
    );
    const ok = results.filter((r) => r.statusCode === 200).length;
    const refused = results.filter((r) => r.statusCode === 409).length;
    const events = await db.custodyEvent.count({
      where: {
        assetId: s.assetId,
        type: 'CHECK_OUT',
        recordedAt: { gte: new Date(Date.now() - 60_000) },
      },
    });
    concurrency.push({
      test: '5 simultaneous check-outs of one asset',
      round,
      outcome: `${ok} accepted, ${refused} refused, ${events} event(s)`,
      pass: ok === 1 && refused === 4 && events === 1,
    });
    await web(`/v1/assets/${s.assetId}/actions`, { action: 'CHECK_IN' });

    const tag = await db.tag.findFirstOrThrow({ where: { assetId: s.assetId, active: true } });
    const key = crypto.randomUUID();
    const before = await db.custodyEvent.count({ where: { assetId: s.assetId } });
    const taps = await Promise.all(Array.from({ length: 5 }, () => tap(nimal.uid, tag.uid, key)));
    const after = await db.custodyEvent.count({ where: { assetId: s.assetId } });
    const codes = taps.map((t) => t.statusCode).join('/');
    concurrency.push({
      test: '5 copies of one tap (same idempotency key) at once',
      round,
      outcome: `HTTP ${codes}; ${after - before} event(s)`,
      pass: after - before === 1,
    });
    await web(`/v1/assets/${s.assetId}/actions`, { action: 'CHECK_IN' });
  }
}

// ─── 3. Seeded random walk ───
const stockBaseline = new Map(
  (await db.stockLevel.findMany()).map((l) => [`${l.stockItemId}|${l.locationId}`, l.qty]),
);
const runStart = new Date();
const [assets, tags, items] = await Promise.all([
  db.asset.findMany(),
  db.tag.findMany({ where: { active: true } }),
  db.stockItem.findMany({ include: { levels: true } }),
]);
const ALL_ACTIONS: AssetAction[] = [
  'CHECK_OUT',
  'LEND',
  'CHECK_IN',
  'RETURN_LEND',
  'TRANSFER',
  'MOVE_LOCATION',
  'FAULT_REPORTED',
  'SENT_FOR_REPAIR',
  'REPAIRED',
  'RETIRED',
];
const bays = locations.filter((l) => l.kind === 'BAY');
const destination = () => {
  const l = rng.pick(bays);
  return rng.chance(0.5)
    ? undefined
    : rng.chance(0.5)
      ? { siteId: l.siteId, locationId: l.id }
      : { siteId: rng.pick(sites).id };
};

function bodyFor(a: AssetAction, owner: string): object {
  const person = rng.pick(people);
  const otherBiz = rng.pick(businesses.filter((b) => b.id !== owner)).id;
  const dueBackAt = new Date(Date.now() + rng.int(-24, 48) * 3_600_000).toISOString();
  switch (a) {
    case 'CHECK_OUT':
      return {
        action: a,
        toPersonId: person.id,
        dueBackAt,
        ...(rng.chance(0.5) ? { toSiteId: rng.pick(sites).id } : {}),
      };
    case 'LEND':
      return {
        action: a,
        toPersonId: person.id,
        forBusinessId: rng.chance(0.85) ? otherBiz : owner,
        dueBackAt,
      };
    case 'TRANSFER':
      return { action: a, toPersonId: person.id };
    case 'CHECK_IN':
    case 'RETURN_LEND':
    case 'MOVE_LOCATION':
    case 'REPAIRED':
    case 'SENT_FOR_REPAIR': {
      const to = destination();
      return to ? { action: a, to } : { action: a };
    }
    default:
      return { action: a, note: 'evaluation' };
  }
}

interface Tally {
  attempted: number;
  accepted: number;
  refused: number;
  inconsistent: number;
}
const tally = new Map<string, Tally>();
const problems: string[] = [];
const count = (kind: string, field: keyof Tally) => {
  const t = tally.get(kind) ?? { attempted: 0, accepted: 0, refused: 0, inconsistent: 0 };
  t[field]++;
  tally.set(kind, t);
};

const asSnapshot = (s: Awaited<ReturnType<typeof snapshot>>, owner: string): AssetSnapshot => ({
  ...s,
  ownerBusinessId: owner,
});
const retireBudget = { left: 2 }; // a couple of retirements, so most of the fleet stays in play

// ─── Kits in the walk: build up to three, add lines, send them out and bring them back ───
const MAX_KITS = 3;
const kitIds: string[] = [];
/** Why kit operations were refused, by error code: shows the refusals are the expected ones. */
const kitRefusals = new Map<string, number>();

/** What must hold for one kit, whatever happened to its assets one by one. */
async function kitViolations(kitId: string): Promise<string[]> {
  const kit = await db.kit.findUniqueOrThrow({ where: { id: kitId } });
  const holding = await db.assetState.findMany({ where: { kitId } });
  const v: string[] = [];
  if (kit.state === 'READY' && holding.length)
    v.push(`ready but ${holding.length} asset(s) still in it`);
  for (const h of holding) {
    if (h.status !== 'IN_USE' && h.status !== 'FAULTY')
      v.push(`asset in the kit while ${h.status}`);
  }
  return v;
}

const BACK_TO_STORE: AssetAction[] = ['CHECK_IN', 'RETURN_LEND', 'REPAIRED'];

/** Before packing, staff bring the kit's assets back to the store, as they would in practice. */
async function bringBack(assetIds: string[]): Promise<void> {
  for (const id of assetIds) {
    const asset = assets.find((a) => a.id === id)!;
    for (let step = 0; step < 3; step++) {
      const before = await snapshot(id);
      if (before.status === 'AVAILABLE') break;
      const a = availableActions(asSnapshot(before, asset.ownerBusinessId)).find((x) =>
        BACK_TO_STORE.includes(x),
      );
      if (!a) break;
      const kind = `kit prep ${a}`;
      count(kind, 'attempted');
      const res = await web(`/v1/assets/${id}/actions`, { action: a });
      count(kind, res.statusCode === 200 ? 'accepted' : 'refused');
      const after = await snapshot(id);
      const issues = invariantViolations(after);
      if (res.statusCode === 200 && after.lastEventId === before.lastEventId) {
        issues.push('accepted but no event recorded');
      }
      if (res.statusCode !== 200) issues.push(`allowed action refused: HTTP ${res.statusCode}`);
      if (issues.length) {
        count(kind, 'inconsistent');
        problems.push(`${kind} on ${asset.equipmentCode}: ${issues.join('; ')}`);
        break;
      }
    }
  }
}

async function kitOperation(): Promise<void> {
  const ready = kitIds.length < MAX_KITS && (kitIds.length === 0 || rng.chance(0.15));
  let kind: string;
  let res;
  const kitId = ready ? null : rng.pick(kitIds);
  let eventsBefore = await db.custodyEvent.count();
  const kitBefore = kitId ? await db.kit.findUniqueOrThrow({ where: { id: kitId } }) : null;
  if (!kitId) {
    kind = 'kit create';
    count(kind, 'attempted');
    res = await web('/v1/kits', {
      name: `Evaluation kit ${kitIds.length + 1}`,
      leadPersonId: rng.pick(people).id,
      forBusinessId: rng.pick(businesses).id,
    });
    if (res.statusCode === 201 || res.statusCode === 200) kitIds.push(res.json().id);
  } else {
    // Mostly what the kit's state allows, sometimes what it doesn't (which must be refused).
    const out = kitBefore!.state === 'OUT';
    const r = out
      ? rng.chance(0.7)
        ? 0.9
        : rng.next() * 0.8
      : rng.next() * (rng.chance(0.9) ? 0.8 : 1);
    const lines = await db.kitLine.findMany({ where: { kitId } });
    if (r < 0.45) {
      // Mostly a free asset, sometimes one that's out, retired or in another kit.
      const asset = rng.pick(assets);
      kind = 'kit add asset';
      count(kind, 'attempted');
      res = await web(`/v1/kits/${kitId}/lines`, { assetId: asset.id });
    } else if (r < 0.6) {
      kind = 'kit add stock';
      count(kind, 'attempted');
      res = await web(`/v1/kits/${kitId}/lines`, {
        stockItemId: rng.pick(items).id,
        qty: rng.int(1, 5),
      });
    } else if (r < 0.8) {
      if (!out && rng.chance(0.7)) {
        await bringBack(lines.filter((l) => l.assetId).map((l) => l.assetId!));
        eventsBefore = await db.custodyEvent.count();
      }
      kind = 'kit out';
      count(kind, 'attempted');
      res = await web(`/v1/kits/${kitId}/out`, {
        dueBackAt: new Date(Date.now() + rng.int(-12, 48) * 3_600_000).toISOString(),
        ...(rng.chance(0.5) ? { toSiteId: rng.pick(sites).id } : {}),
      });
    } else {
      // Return some unused stock, now and then more than went out.
      const returns = lines
        .filter((l) => l.stockItemId && rng.chance(0.5))
        .map((l) => ({ stockItemId: l.stockItemId!, qty: rng.int(1, l.qty + 1) }));
      kind = 'kit in';
      count(kind, 'attempted');
      res = await web(`/v1/kits/${kitId}/in`, { returns });
    }
  }
  const accepted = res.statusCode < 300;
  count(kind, accepted ? 'accepted' : 'refused');
  if (!accepted) {
    const code = `${kind}: ${res.json().code ?? res.statusCode}`;
    kitRefusals.set(code, (kitRefusals.get(code) ?? 0) + 1);
  }
  const issues: string[] = [];
  if (res.statusCode >= 500) issues.push(`HTTP ${res.statusCode} ${res.body}`);
  const recorded = (await db.custodyEvent.count()) - eventsBefore;
  if (!accepted && recorded) issues.push(`refused but ${recorded} event(s) recorded`);
  if (kitId) {
    const kit = await db.kit.findUniqueOrThrow({ where: { id: kitId }, include: { lines: true } });
    if (!accepted && kit.state !== kitBefore!.state)
      issues.push('refused but the kit changed state');
    if (accepted && (kind === 'kit out' || kind === 'kit in')) {
      const ids = res.json().eventIds as string[];
      if (recorded !== ids.length)
        issues.push(`${ids.length} event(s) reported, ${recorded} recorded`);
    }
    if (accepted && kind === 'kit out') {
      const assetLines = kit.lines.filter((l) => l.assetId).map((l) => l.assetId!);
      const states = await db.assetState.findMany({ where: { assetId: { in: assetLines } } });
      if (kit.state !== 'OUT') issues.push('sent out but not marked out');
      if (states.some((st) => st.kitId !== kitId || st.status !== 'IN_USE')) {
        issues.push('sent out but not every asset line is out with the kit');
      }
    }
    if (accepted && kind === 'kit in' && kit.state !== 'READY')
      issues.push('returned but still out');
    issues.push(...(await kitViolations(kitId)));
  }
  if (issues.length) {
    count(kind, 'inconsistent');
    problems.push(`${kind}: ${issues.join('; ')}`);
  }
}

for (let i = 0; i < OPS; i++) {
  const roll = rng.next();
  if (roll < 0.2) {
    // Stock movement.
    const item = rng.pick(items);
    const loc =
      item.levels.length && rng.chance(0.8) ? item.levels[0]!.locationId : rng.pick(bays).id;
    const type = rng.pick(['ISSUE', 'RECEIVE', 'ADJUST'] as const);
    const body =
      type === 'ADJUST'
        ? { type, locationId: loc, countedQty: rng.int(0, 30) }
        : { type, locationId: loc, qty: rng.int(1, type === 'ISSUE' ? 12 : 10) };
    const kind = `stock ${type}`;
    count(kind, 'attempted');
    const res = await app.inject({
      method: 'POST',
      url: `/v1/stock-items/${item.id}/movements`,
      headers: { cookie, 'idempotency-key': crypto.randomUUID() },
      payload: body,
    });
    count(kind, res.statusCode === 200 ? 'accepted' : 'refused');
    if (res.statusCode >= 500) {
      count(kind, 'inconsistent');
      problems.push(`${kind}: HTTP ${res.statusCode}`);
    }
    continue;
  }
  if (roll < 0.3) {
    await kitOperation();
    continue;
  }

  const asset = rng.pick(assets);
  const before = await snapshot(asset.id);
  let kind: string;
  let changed: boolean | null; // whether the operation claims to have changed custody
  if (roll < 0.55) {
    // Reader tap: random person (sometimes an unknown card), the asset's tag.
    const tag = tags.find((t) => t.assetId === asset.id);
    if (!tag) continue;
    kind = 'reader tap';
    count(kind, 'attempted');
    const res = await tap(rng.chance(0.05) ? '04FFFFFFFFFFFF' : rng.pick(cards).uid, tag.uid);
    const outcome = res.json().outcome as string;
    changed = ['CHECKED_OUT', 'CHECKED_IN', 'TRANSFERRED'].includes(outcome);
    count(kind, changed ? 'accepted' : 'refused');
  } else {
    // Web action: mostly one the asset allows now, sometimes any action at all.
    const allowed = availableActions(asSnapshot(before, asset.ownerBusinessId)).filter(
      (a) => a !== 'RETIRED' || retireBudget.left > 0,
    );
    const a = allowed.length && rng.chance(0.8) ? rng.pick(allowed) : rng.pick(ALL_ACTIONS);
    if (a === 'RETIRED' && retireBudget.left-- <= 0) continue;
    kind = `web ${a}`;
    count(kind, 'attempted');
    const res = await web(`/v1/assets/${asset.id}/actions`, bodyFor(a, asset.ownerBusinessId));
    changed = res.statusCode === 200;
    count(kind, changed ? 'accepted' : 'refused');
    if (res.statusCode >= 500) problems.push(`${kind}: HTTP ${res.statusCode} ${res.body}`);
  }

  const after = await snapshot(asset.id);
  const issues = invariantViolations(after);
  const moved = after.lastEventId !== before.lastEventId;
  if (changed && !moved) issues.push('accepted but no event recorded');
  if (!changed && moved) issues.push('refused but the state changed');
  if (issues.length) {
    count(kind, 'inconsistent');
    problems.push(`${kind} on ${asset.equipmentCode}: ${issues.join('; ')}`);
  }
}

// ─── Final audit: every asset against its log, every stock level against its movements ───
async function finalAudit(db: Db) {
  const out: {
    assetsChecked: number;
    replayMismatches: string[];
    lastEventMismatches: number;
    stateRows: number;
    stockMismatches: string[];
    kitsChecked: number;
    kitMismatches: string[];
  } = {
    assetsChecked: 0,
    replayMismatches: [],
    lastEventMismatches: 0,
    stateRows: 0,
    stockMismatches: [],
    kitsChecked: 0,
    kitMismatches: [],
  };
  const all = await db.asset.findMany({ include: { state: true } });
  out.stateRows = await db.assetState.count();
  for (const a of all) {
    out.assetsChecked++;
    const events = await db.custodyEvent.findMany({
      where: { assetId: a.id },
      orderBy: { id: 'asc' },
    });
    const r = replay(a.ownerBusinessId, events);
    if (!r.ok) out.replayMismatches.push(`${a.equipmentCode}: ${r.reason}`);
    else if (a.state) {
      const diff = differences(r.state, a.state);
      if (diff.length) out.replayMismatches.push(`${a.equipmentCode}: ${diff.join('; ')}`);
    }
    if (a.state?.lastEventId !== (events.at(-1)?.id ?? null)) out.lastEventMismatches++;
  }
  const levels = await db.stockLevel.findMany();
  const moves = await db.custodyEvent.findMany({
    where: { stockItemId: { not: null }, recordedAt: { gte: runStart } },
  });
  const expected = new Map(stockBaseline);
  for (const m of moves) {
    const loc = m.type === 'STOCK_ISSUE' ? m.fromLocationId : m.toLocationId;
    const key = `${m.stockItemId}|${loc}`;
    const delta = m.type === 'STOCK_ISSUE' ? -(m.qty ?? 0) : (m.qty ?? 0);
    expected.set(key, (expected.get(key) ?? 0) + delta);
  }
  for (const l of levels) {
    const key = `${l.stockItemId}|${l.locationId}`;
    if ((expected.get(key) ?? 0) !== l.qty)
      out.stockMismatches.push(`${key}: movements give ${expected.get(key)}, level is ${l.qty}`);
    if (l.qty < 0) out.stockMismatches.push(`${key}: negative quantity ${l.qty}`);
  }
  for (const kit of await db.kit.findMany()) {
    out.kitsChecked++;
    for (const v of await kitViolations(kit.id)) out.kitMismatches.push(`${kit.name}: ${v}`);
  }
  return out;
}
const audit = await finalAudit(db);
const totalEvents = await db.custodyEvent.count();
await sys.close();

// ─── Results ───
writeCsv(
  'rq1-scenarios.csv',
  ['scenario', 'step', 'expected', 'actual', 'pass'],
  checks.map((c) => [c.scenario, c.step, c.expected, c.actual, c.pass]),
);
writeCsv(
  'rq1-concurrency.csv',
  ['test', 'round', 'outcome', 'pass'],
  concurrency.map((c) => [c.test, c.round, c.outcome, c.pass]),
);
const tallyRows = [...tally.entries()].sort(([a], [b]) => a.localeCompare(b));
writeCsv(
  'rq1-random-walk.csv',
  ['operation', 'attempted', 'accepted', 'refused', 'inconsistent'],
  tallyRows.map(([k, t]) => [k, t.attempted, t.accepted, t.refused, t.inconsistent]),
);
const inconsistent =
  problems.length +
  audit.replayMismatches.length +
  audit.lastEventMismatches +
  audit.stockMismatches.length +
  audit.kitMismatches.length +
  (audit.stateRows === audit.assetsChecked ? 0 : 1);
const summary = {
  study: 'RQ1 model correctness',
  data: 'Seeded STTPS scenario plus a seeded random walk on a scratch database; not live operational data.',
  seed: SEED,
  randomOperations: OPS,
  scenarioChecks: { total: checks.length, passed: checks.filter((c) => c.pass).length },
  concurrencyChecks: {
    total: concurrency.length,
    passed: concurrency.filter((c) => c.pass).length,
  },
  randomWalk: Object.fromEntries(tallyRows),
  kitRefusals: Object.fromEntries([...kitRefusals].sort(([a], [b]) => a.localeCompare(b))),
  finalAudit: { ...audit, totalEvents },
  inconsistentStates: inconsistent,
  problems: problems.slice(0, 50),
};
writeJson('rq1-summary.json', summary);
console.log(
  `RQ1: scenarios ${summary.scenarioChecks.passed}/${summary.scenarioChecks.total}, ` +
    `concurrency ${summary.concurrencyChecks.passed}/${summary.concurrencyChecks.total}, ` +
    `${OPS} random operations, ${audit.assetsChecked} assets replayed, inconsistent states: ${inconsistent}`,
);
if (
  inconsistent ||
  summary.scenarioChecks.passed < checks.length ||
  summary.concurrencyChecks.passed < concurrency.length
) {
  console.log(
    JSON.stringify(
      {
        problems: summary.problems,
        audit,
        failed: checks.filter((c) => !c.pass),
        concurrency: concurrency.filter((c) => !c.pass),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
}
