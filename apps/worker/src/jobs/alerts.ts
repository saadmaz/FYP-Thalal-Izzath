import type { Db } from '@fyp/db';
import type { AlertThresholds } from '@fyp/shared';
import { scanAlerts } from '../alerts/scan';
import type { Job } from './types';

export function alertsJob(db: Db, cron: string, thresholds: AlertThresholds): Job {
  return {
    name: 'alerts',
    cron,
    run: async () => {
      for (const r of await scanAlerts(db, new Date(), thresholds)) {
        if (r.created || r.updated || r.reopened || r.resolved) {
          console.log(
            `[worker] alerts org=${r.orgId} active=${r.active} +${r.created} ~${r.updated} ↺${r.reopened} ✓${r.resolved}`,
          );
        }
      }
    },
  };
}
