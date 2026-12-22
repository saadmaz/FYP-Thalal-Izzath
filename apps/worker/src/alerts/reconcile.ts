import type { Db } from '@fyp/db';
import {
  REALTIME_CHANNEL,
  SEVERITY_RANK,
  type DesiredAlert,
  type RealtimeMessage,
} from '@fyp/shared';

export interface ReconcileSummary {
  created: number;
  updated: number;
  reopened: number;
  resolved: number;
}

/**
 * Makes the stored alerts match the desired set, keyed by dedupeKey:
 * - new key: create; key seen before but resolved: reopen (the condition came back)
 * - changed severity or wording: update, and re-open an acknowledged alert that got worse
 * - open or acknowledged alert no longer desired: resolve (the cause was fixed)
 * Running it again with the same input changes nothing.
 */
export async function reconcileAlerts(
  db: Db,
  orgId: string,
  desired: DesiredAlert[],
  now: Date,
): Promise<ReconcileSummary> {
  const keys = desired.map((d) => d.dedupeKey);
  const existing = await db.alert.findMany({
    where: { orgId, OR: [{ status: { not: 'RESOLVED' } }, { dedupeKey: { in: keys } }] },
  });
  const byKey = new Map(existing.map((a) => [a.dedupeKey, a]));
  const summary: ReconcileSummary = { created: 0, updated: 0, reopened: 0, resolved: 0 };
  const changed: string[] = [];

  for (const d of desired) {
    const fields = {
      type: d.type,
      severity: d.severity,
      title: d.title,
      detail: d.detail,
      assetId: d.assetId ?? null,
      stockItemId: d.stockItemId ?? null,
      readerId: d.readerId ?? null,
    };
    const current = byKey.get(d.dedupeKey);
    if (!current) {
      const created = await db.alert.create({ data: { orgId, dedupeKey: d.dedupeKey, ...fields } });
      summary.created++;
      changed.push(created.id);
    } else if (current.status === 'RESOLVED') {
      await db.alert.update({
        where: { id: current.id },
        data: { ...fields, status: 'OPEN', resolvedAt: null, acknowledgedAt: null },
      });
      summary.reopened++;
      changed.push(current.id);
    } else if (
      current.type !== d.type ||
      current.severity !== d.severity ||
      current.title !== d.title ||
      current.detail !== d.detail
    ) {
      const worse = SEVERITY_RANK[d.severity] > SEVERITY_RANK[current.severity];
      await db.alert.update({
        where: { id: current.id },
        data: {
          ...fields,
          ...(worse &&
            current.status === 'ACKNOWLEDGED' && { status: 'OPEN', acknowledgedAt: null }),
        },
      });
      summary.updated++;
      changed.push(current.id);
    }
  }

  const wanted = new Set(keys);
  for (const a of existing) {
    if (a.status === 'RESOLVED' || wanted.has(a.dedupeKey)) continue;
    await db.alert.update({ where: { id: a.id }, data: { status: 'RESOLVED', resolvedAt: now } });
    summary.resolved++;
    changed.push(a.id);
  }

  for (const alertId of changed) {
    const message: RealtimeMessage = {
      type: 'alert.changed',
      orgId,
      alertId,
      at: new Date().toISOString(),
    };
    await db.$executeRaw`SELECT pg_notify(${REALTIME_CHANNEL}, ${JSON.stringify(message)})`;
  }
  return summary;
}
