import { Prisma, type Db } from '@fyp/db';
import type { AddKitLineRequest, KitInRequest, KitOutRequest, KitView } from '@fyp/shared';
import { HttpError, notFound } from '../../plugins/errors';
import { assetSummaryInclude, toAssetSummary } from '../assets/assets.mapper';
import { applyAssetCommandInTx, notify } from '../custody/custody.service';
import { References, type DbClient } from '../references';
import { applyStockMovementInTx } from '../stock/stock.service';

type Tx = Prisma.TransactionClient;
const HOUR = 3_600_000;

export const kitInclude = {
  leadPerson: { select: { id: true, displayName: true } },
  forBusiness: { select: { id: true, code: true, name: true } },
  lines: {
    include: {
      asset: { include: assetSummaryInclude },
      stockItem: { select: { id: true, sku: true, name: true, unit: true } },
    },
    orderBy: { addedAt: 'asc' },
  },
} satisfies Prisma.KitInclude;

type KitWithLines = Prisma.KitGetPayload<{ include: typeof kitInclude }>;

export function toKitView(kit: KitWithLines, now = new Date()): KitView {
  return {
    id: kit.id,
    name: kit.name,
    colour: kit.colour,
    state: kit.state,
    lead: kit.leadPerson ? { id: kit.leadPerson.id, name: kit.leadPerson.displayName } : null,
    forBusiness: kit.forBusiness,
    outAt: kit.outAt?.toISOString() ?? null,
    dueBackAt: kit.dueBackAt?.toISOString() ?? null,
    overdue: Boolean(kit.state === 'OUT' && kit.dueBackAt && kit.dueBackAt < now),
    lines: kit.lines.map((line) => ({
      id: line.id,
      asset: line.asset ? toAssetSummary(line.asset, now) : null,
      stockItem: line.stockItem,
      qty: line.qty,
    })),
  };
}

export async function loadKit(db: DbClient, orgId: string, id: string): Promise<KitWithLines> {
  const kit = await db.kit.findFirst({ where: { id, orgId }, include: kitInclude });
  if (!kit) throw notFound('Kit');
  return kit;
}

/** Locks the kit row so two requests can't send out or return the same kit at once. */
async function lockKit(tx: Tx, orgId: string, id: string): Promise<KitWithLines> {
  await tx.$queryRaw`SELECT id FROM kits WHERE id = ${id}::uuid FOR UPDATE`;
  return loadKit(tx, orgId, id);
}

const kitChanged = (tx: Tx, orgId: string, kitId: string) =>
  notify(tx, { type: 'kit.changed', orgId, kitId, at: new Date().toISOString() });

function requireReady(kit: KitWithLines) {
  if (kit.state !== 'READY') {
    throw new HttpError(409, 'KIT_NOT_READY', 'This kit is out. Return it before changing it.');
  }
}

export async function addKitLine(db: Db, orgId: string, kitId: string, body: AddKitLineRequest) {
  return db.$transaction(async (tx) => {
    const kit = await lockKit(tx, orgId, kitId);
    requireReady(kit);
    if ('assetId' in body) {
      const asset = await tx.asset.findFirst({
        where: { id: body.assetId, orgId },
        include: { state: true, kitLines: { include: { kit: { select: { name: true } } } } },
      });
      if (!asset) throw notFound('Asset');
      if (asset.state?.status === 'RETIRED') {
        throw new HttpError(409, 'ASSET_RETIRED', 'A retired asset cannot go in a kit.');
      }
      const current = asset.kitLines[0];
      if (current) {
        throw new HttpError(409, 'ALREADY_IN_KIT', `This asset is already in ${current.kit.name}.`);
      }
      await tx.kitLine.create({ data: { kitId, assetId: asset.id, qty: 1 } });
    } else {
      const item = await tx.stockItem.count({ where: { id: body.stockItemId, orgId } });
      if (!item) throw notFound('Stock item');
      const existing = kit.lines.find((l) => l.stockItemId === body.stockItemId);
      if (existing) {
        await tx.kitLine.update({
          where: { id: existing.id },
          data: { qty: { increment: body.qty } },
        });
      } else {
        await tx.kitLine.create({ data: { kitId, stockItemId: body.stockItemId, qty: body.qty } });
      }
    }
    await kitChanged(tx, orgId, kitId);
    return loadKit(tx, orgId, kitId);
  });
}

export async function removeKitLine(db: Db, orgId: string, kitId: string, lineId: string) {
  return db.$transaction(async (tx) => {
    const kit = await lockKit(tx, orgId, kitId);
    requireReady(kit);
    if (!kit.lines.some((l) => l.id === lineId)) throw notFound('Kit line');
    await tx.kitLine.delete({ where: { id: lineId } });
    await kitChanged(tx, orgId, kitId);
    return loadKit(tx, orgId, kitId);
  });
}

export interface KitMoveResult {
  kit: KitWithLines;
  eventIds: string[];
  replayed: boolean;
}

/** Events of one kit request share the key prefix `<key>#`, so a retry is recognised. */
async function findReplay(db: Db, orgId: string, kitId: string, key: string | null) {
  if (!key) return null;
  const events = await db.custodyEvent.findMany({
    where: { idempotencyKey: { startsWith: `${key}#` } },
    select: { id: true, kitId: true, orgId: true },
    orderBy: { id: 'asc' },
  });
  if (events.length === 0) return null;
  if (events.some((e) => e.kitId !== kitId || e.orgId !== orgId)) {
    throw new HttpError(
      409,
      'IDEMPOTENCY_KEY_REUSED',
      'This idempotency key was used for something else.',
    );
  }
  return {
    kit: await loadKit(db, orgId, kitId),
    eventIds: events.map((e) => e.id),
    replayed: true,
  };
}

/**
 * Sends a whole kit out in one transaction: every asset goes to the lead (KIT_OUT) and every
 * stock line is issued. If any part fails, nothing changes. The lines stay on the kit.
 */
export async function kitOut(
  db: Db,
  orgId: string,
  kitId: string,
  body: KitOutRequest,
  opts: { defaultDueHours: number; idempotencyKey: string | null; actorUserId?: string | null },
): Promise<KitMoveResult> {
  const replay = await findReplay(db, orgId, kitId, opts.idempotencyKey);
  if (replay) return replay;
  const refs = new References(db, orgId);

  return db.$transaction(async (tx) => {
    const kit = await lockKit(tx, orgId, kitId);
    requireReady(kit);
    if (kit.lines.length === 0)
      throw new HttpError(409, 'KIT_EMPTY', 'Add items to the kit first.');

    const leadId = body.leadPersonId ?? kit.leadPersonId;
    if (!leadId) throw new HttpError(422, 'LEAD_REQUIRED', 'Choose who takes the kit.');
    const lead = await refs.person(leadId);
    const forBusinessId = body.forBusinessId
      ? await refs.business(body.forBusinessId)
      : (kit.forBusinessId ?? lead.homeBusinessId);
    if (!forBusinessId) {
      throw new HttpError(422, 'BUSINESS_REQUIRED', 'Choose which business the kit is for.');
    }
    const toSiteId = body.toSiteId ? await refs.site(body.toSiteId) : null;
    const now = new Date();
    const dueBackAt = body.dueBackAt
      ? new Date(body.dueBackAt)
      : new Date(now.getTime() + opts.defaultDueHours * HOUR);

    const key = (part: string) => (opts.idempotencyKey ? `${opts.idempotencyKey}#${part}` : null);
    const eventIds: string[] = [];

    // A fixed order keeps lock order stable between concurrent requests.
    const assetLines = kit.lines
      .filter((l) => l.asset)
      .sort((a, b) => a.assetId!.localeCompare(b.assetId!));
    for (const line of assetLines) {
      const asset = line.asset!;
      try {
        const event = await applyAssetCommandInTx(tx, {
          orgId,
          assetId: asset.id,
          command: {
            action: 'KIT_OUT',
            kitId,
            toPersonId: lead.id,
            forBusinessId,
            dueBackAt,
            toSiteId,
          },
          source: 'WEB',
          actorUserId: opts.actorUserId ?? null,
          occurredAt: now,
          note: body.note,
          idempotencyKey: key(`asset:${asset.id}`),
        });
        eventIds.push(event.id);
      } catch (err) {
        throw prefixed(err, asset.equipmentCode);
      }
    }

    for (const line of kit.lines.filter((l) => l.stockItem)) {
      const item = line.stockItem!;
      // Take from the fullest locations first; fail if there isn't enough in total.
      const levels = await tx.stockLevel.findMany({
        where: { stockItemId: item.id, qty: { gt: 0 } },
        orderBy: [{ qty: 'desc' }, { locationId: 'asc' }],
      });
      let needed = line.qty;
      for (const level of levels) {
        if (needed === 0) break;
        const take = Math.min(needed, level.qty);
        const event = await applyStockMovementInTx(tx, {
          orgId,
          stockItemId: item.id,
          locationId: level.locationId,
          movement: 'ISSUE',
          qty: take,
          toPersonId: lead.id,
          toSiteId,
          kitId,
          note: body.note,
          source: 'WEB',
          actorUserId: opts.actorUserId ?? null,
          occurredAt: now,
          idempotencyKey: key(`stock:${item.id}:${level.locationId}`),
        });
        if (event) eventIds.push(event.id);
        needed -= take;
      }
      if (needed > 0) {
        throw new HttpError(
          409,
          'INSUFFICIENT_STOCK',
          `${item.name}: ${line.qty} ${item.unit} needed, only ${line.qty - needed} in stock.`,
        );
      }
    }

    await tx.kit.update({
      where: { id: kitId },
      data: { state: 'OUT', outAt: now, dueBackAt, leadPersonId: lead.id, forBusinessId },
    });
    await kitChanged(tx, orgId, kitId);
    return { kit: await loadKit(tx, orgId, kitId), eventIds, replayed: false };
  });
}

/**
 * Returns a kit. Every asset that went out with it (found by kit id, not by holder or name)
 * goes back to its home bay; unused consumables listed in `returns` go back on the shelf.
 */
export async function kitIn(
  db: Db,
  orgId: string,
  kitId: string,
  body: KitInRequest,
  opts: { idempotencyKey: string | null; actorUserId?: string | null },
): Promise<KitMoveResult> {
  const replay = await findReplay(db, orgId, kitId, opts.idempotencyKey);
  if (replay) return replay;
  const refs = new References(db, orgId);

  return db.$transaction(async (tx) => {
    const kit = await lockKit(tx, orgId, kitId);
    if (kit.state !== 'OUT') throw new HttpError(409, 'KIT_NOT_OUT', 'This kit is not out.');
    const now = new Date();
    const key = (part: string) => (opts.idempotencyKey ? `${opts.idempotencyKey}#${part}` : null);
    const eventIds: string[] = [];

    const assets = await tx.asset.findMany({
      where: { orgId, state: { kitId } },
      select: { id: true, equipmentCode: true, homeLocationId: true },
      orderBy: { id: 'asc' },
    });
    for (const asset of assets) {
      try {
        const event = await applyAssetCommandInTx(tx, {
          orgId,
          assetId: asset.id,
          command: {
            action: 'KIT_IN',
            kitId,
            to: await refs.destination(undefined, asset.homeLocationId),
          },
          source: 'WEB',
          actorUserId: opts.actorUserId ?? null,
          occurredAt: now,
          note: body.note,
          idempotencyKey: key(`asset:${asset.id}`),
        });
        eventIds.push(event.id);
      } catch (err) {
        throw prefixed(err, asset.equipmentCode);
      }
    }

    for (const ret of body.returns) {
      // Unused stock goes back where most of it came from on this trip.
      const issued = await tx.custodyEvent.groupBy({
        by: ['fromLocationId'],
        where: {
          kitId,
          stockItemId: ret.stockItemId,
          type: 'STOCK_ISSUE',
          occurredAt: { gte: kit.outAt ?? now },
        },
        _sum: { qty: true },
        orderBy: { _sum: { qty: 'desc' } },
      });
      const total = issued.reduce((sum, row) => sum + (row._sum.qty ?? 0), 0);
      if (ret.qty > total) {
        throw new HttpError(
          422,
          'RETURN_EXCEEDS_ISSUED',
          `Only ${total} of that item went out with this kit.`,
        );
      }
      const event = await applyStockMovementInTx(tx, {
        orgId,
        stockItemId: ret.stockItemId,
        locationId: issued[0]!.fromLocationId!,
        movement: 'RECEIVE',
        qty: ret.qty,
        kitId,
        note: body.note ?? 'Unused, returned with kit',
        source: 'WEB',
        actorUserId: opts.actorUserId ?? null,
        occurredAt: now,
        idempotencyKey: key(`stock:${ret.stockItemId}`),
      });
      if (event) eventIds.push(event.id);
    }

    await tx.kit.update({
      where: { id: kitId },
      data: { state: 'READY', outAt: null, dueBackAt: null },
    });
    await kitChanged(tx, orgId, kitId);
    return { kit: await loadKit(tx, orgId, kitId), eventIds, replayed: false };
  });
}

/** Names the asset in a rejection, so "check in all" failures say which item blocked it. */
function prefixed(err: unknown, code: string): unknown {
  if (err instanceof HttpError)
    return new HttpError(err.statusCode, err.code, `${code}: ${err.message}`);
  return err;
}
