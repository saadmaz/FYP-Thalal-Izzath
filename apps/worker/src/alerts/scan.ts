import type { Db } from '@fyp/db';
import { DEFAULT_THRESHOLDS, evaluateAlerts, type AlertThresholds } from '@fyp/shared';
import { gatherAlertInputs } from './gather';
import { reconcileAlerts, type ReconcileSummary } from './reconcile';

export interface OrgScan extends ReconcileSummary {
  orgId: string;
  active: number;
}

/** One alert pass over every organisation, as at `now` (a simulated time in evaluation runs). */
export async function scanAlerts(
  db: Db,
  now: Date = new Date(),
  thresholds: AlertThresholds = DEFAULT_THRESHOLDS,
): Promise<OrgScan[]> {
  const orgs = await db.organisation.findMany({ select: { id: true } });
  const results: OrgScan[] = [];
  for (const { id: orgId } of orgs) {
    const desired = evaluateAlerts(await gatherAlertInputs(db, orgId, now), now, thresholds);
    const summary = await reconcileAlerts(db, orgId, desired, now);
    results.push({ orgId, active: desired.length, ...summary });
  }
  return results;
}
