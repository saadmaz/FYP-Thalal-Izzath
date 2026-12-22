import type { Db } from '@fyp/db';
import { lastServiceFor, nextMaintenanceDue, planApplies, type AlertInputs } from '@fyp/shared';

const USE_EVENTS = ['CHECK_OUT', 'LEND', 'KIT_OUT'] as const;

/** Reads what the alert rules need for one organisation. */
export async function gatherAlertInputs(db: Db, orgId: string, now: Date): Promise<AlertInputs> {
  const label = (a: { equipmentCode: string; name: string }) => `${a.equipmentCode} ${a.name}`;

  const [overdueStates, plans, assets, records, items, totals, faults, readers] = await Promise.all(
    [
      db.assetState.findMany({
        where: { status: 'IN_USE', dueBackAt: { lt: now }, asset: { orgId } },
        include: {
          asset: { select: { equipmentCode: true, name: true } },
          holderPerson: { select: { displayName: true } },
        },
      }),
      db.maintenancePlan.findMany({ where: { orgId, active: true } }),
      db.asset.findMany({
        where: { orgId, NOT: { state: { status: 'RETIRED' } } },
        select: { id: true, equipmentCode: true, name: true, assetTypeId: true, createdAt: true },
      }),
      db.maintenanceRecord.findMany({
        where: { status: 'DONE', asset: { orgId }, performedAt: { not: null, lte: now } },
        select: { id: true, assetId: true, planId: true, performedAt: true },
        orderBy: { performedAt: 'desc' },
      }),
      db.stockItem.findMany({
        where: { orgId },
        select: { id: true, sku: true, name: true, unit: true, reorderLevel: true },
      }),
      db.stockLevel.groupBy({
        by: ['stockItemId'],
        where: { stockItem: { orgId } },
        _sum: { qty: true },
      }),
      db.faultReport.findMany({
        where: { resolvedAt: null, asset: { orgId } },
        include: { asset: { select: { equipmentCode: true, name: true } } },
      }),
      db.reader.findMany({ where: { orgId, active: true } }),
    ],
  );

  // The checkout that set each due time; a new checkout means a new overdue alert.
  const overdue = await Promise.all(
    overdueStates.map(async (s) => {
      const checkout = await db.custodyEvent.findFirst({
        where: { assetId: s.assetId, type: { in: [...USE_EVENTS] } },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      });
      return {
        assetId: s.assetId,
        label: label(s.asset),
        holderName: s.holderPerson?.displayName ?? null,
        dueBackAt: s.dueBackAt!,
        checkoutEventId: checkout?.id ?? s.lastEventId ?? 'unknown',
      };
    }),
  );

  const maintenance: AlertInputs['maintenance'] = [];
  for (const plan of plans) {
    for (const asset of assets) {
      if (!planApplies(plan, asset)) continue;
      const last = lastServiceFor(records, asset.id, plan.id);
      const usesSince = plan.intervalUses
        ? await db.custodyEvent.count({
            where: {
              assetId: asset.id,
              type: { in: [...USE_EVENTS] },
              ...(last?.performedAt && { occurredAt: { gt: last.performedAt } }),
            },
          })
        : 0;
      maintenance.push({
        assetId: asset.id,
        label: label(asset),
        planId: plan.id,
        planName: plan.name,
        leadDays: plan.leadDays,
        nextDueAt: nextMaintenanceDue(
          plan.intervalDays,
          last?.performedAt ?? null,
          asset.createdAt,
        ),
        intervalUses: plan.intervalUses,
        usesSince,
        lastRecordId: last?.id ?? null,
      });
    }
  }

  const totalOf = new Map(totals.map((t) => [t.stockItemId, t._sum.qty ?? 0]));
  return {
    overdue,
    maintenance,
    stock: items.map((i) => ({
      stockItemId: i.id,
      label: `${i.sku} ${i.name}`,
      unit: i.unit,
      total: totalOf.get(i.id) ?? 0,
      reorderLevel: i.reorderLevel,
    })),
    faults: faults.map((f) => ({
      faultId: f.id,
      assetId: f.assetId,
      label: label(f.asset),
      reportedAt: f.reportedAt,
      note: f.note,
    })),
    readers: readers.map((r) => ({
      readerId: r.id,
      name: r.name,
      lastSeenAt: r.lastSeenAt,
      createdAt: r.createdAt,
    })),
  };
}
