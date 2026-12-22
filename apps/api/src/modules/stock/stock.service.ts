import type { CustodyEvent, EventSource, Prisma } from '@fyp/db';
import { stockStatus, type StockItemView } from '@fyp/shared';
import { HttpError, notFound } from '../../plugins/errors';
import { notify } from '../custody/custody.service';
import type { DbClient } from '../references';

type Tx = Prisma.TransactionClient;

export interface StockMovementInput {
  orgId: string;
  stockItemId: string;
  locationId: string;
  /** ISSUE and RECEIVE take a positive qty; ADJUST takes the counted quantity. */
  movement: 'ISSUE' | 'RECEIVE' | 'ADJUST';
  qty: number;
  toPersonId?: string | null;
  toSiteId?: string | null;
  kitId?: string | null;
  note?: string | null;
  source: EventSource;
  actorUserId?: string | null;
  occurredAt?: Date;
  idempotencyKey?: string | null;
}

/**
 * Changes one stock level and appends the matching event in the caller's transaction.
 * Returns null for a count that matched the recorded level (nothing to record).
 */
export async function applyStockMovementInTx(
  tx: Tx,
  input: StockMovementInput,
): Promise<CustodyEvent | null> {
  const location = await tx.storageLocation.findFirst({
    where: { id: input.locationId, site: { orgId: input.orgId } },
    select: { id: true, siteId: true },
  });
  if (!location) throw new HttpError(422, 'UNKNOWN_LOCATION', 'That location does not exist.');

  let delta: number;
  if (input.movement === 'ISSUE') {
    // Conditional decrement: never goes below zero, and needs no separate lock.
    const updated = await tx.$queryRaw<{ qty: number }[]>`
      UPDATE stock_levels SET qty = qty - ${input.qty}, "updatedAt" = now()
      WHERE "stockItemId" = ${input.stockItemId}::uuid AND "locationId" = ${location.id}::uuid
        AND qty >= ${input.qty}
      RETURNING qty`;
    if (updated.length === 0) {
      throw new HttpError(409, 'INSUFFICIENT_STOCK', 'Not enough of this item at that location.');
    }
    delta = -input.qty;
  } else if (input.movement === 'RECEIVE') {
    await tx.$executeRaw`
      INSERT INTO stock_levels ("stockItemId", "locationId", qty, "updatedAt")
      VALUES (${input.stockItemId}::uuid, ${location.id}::uuid, ${input.qty}, now())
      ON CONFLICT ("stockItemId", "locationId")
      DO UPDATE SET qty = stock_levels.qty + EXCLUDED.qty, "updatedAt" = now()`;
    delta = input.qty;
  } else {
    const rows = await tx.$queryRaw<{ qty: number }[]>`
      SELECT qty FROM stock_levels
      WHERE "stockItemId" = ${input.stockItemId}::uuid AND "locationId" = ${location.id}::uuid
      FOR UPDATE`;
    delta = input.qty - (rows[0]?.qty ?? 0);
    if (delta === 0) return null;
    await tx.$executeRaw`
      INSERT INTO stock_levels ("stockItemId", "locationId", qty, "updatedAt")
      VALUES (${input.stockItemId}::uuid, ${location.id}::uuid, ${input.qty}, now())
      ON CONFLICT ("stockItemId", "locationId")
      DO UPDATE SET qty = EXCLUDED.qty, "updatedAt" = now()`;
  }

  const out = input.movement === 'ISSUE';
  const event = await tx.custodyEvent.create({
    data: {
      orgId: input.orgId,
      type: `STOCK_${input.movement}`,
      occurredAt: input.occurredAt ?? new Date(),
      stockItemId: input.stockItemId,
      qty: input.movement === 'ADJUST' ? delta : input.qty,
      fromSiteId: out ? location.siteId : null,
      fromLocationId: out ? location.id : null,
      toPersonId: out ? (input.toPersonId ?? null) : null,
      toSiteId: out ? (input.toSiteId ?? null) : location.siteId,
      toLocationId: out ? null : location.id,
      kitId: input.kitId ?? null,
      note: input.note ?? null,
      source: input.source,
      actorUserId: input.actorUserId ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
    },
  });
  await notify(tx, {
    type: 'stock.changed',
    orgId: input.orgId,
    stockItemId: input.stockItemId,
    at: new Date().toISOString(),
  });
  return event;
}

export const stockItemInclude = {
  ownerBusiness: { select: { id: true, code: true, name: true } },
  levels: {
    include: {
      location: {
        select: { id: true, name: true, path: true, site: { select: { id: true, name: true } } },
      },
    },
    orderBy: { location: { path: 'asc' } },
  },
} satisfies Prisma.StockItemInclude;

type StockItemWithLevels = Prisma.StockItemGetPayload<{ include: typeof stockItemInclude }>;

export function toStockItemView(item: StockItemWithLevels): StockItemView {
  const total = item.levels.reduce((sum, l) => sum + l.qty, 0);
  return {
    id: item.id,
    sku: item.sku,
    name: item.name,
    description: item.description,
    unit: item.unit,
    owner: item.ownerBusiness,
    reorderLevel: item.reorderLevel,
    maxQty: item.maxQty,
    colour: item.colour,
    total,
    status: stockStatus(total, item.reorderLevel),
    levels: item.levels.map(({ location: { site, ...location }, qty }) => ({
      location,
      site,
      qty,
    })),
  };
}

export async function loadStockItem(db: DbClient, orgId: string, id: string) {
  const item = await db.stockItem.findFirst({ where: { id, orgId }, include: stockItemInclude });
  if (!item) throw notFound('Stock item');
  return item;
}
