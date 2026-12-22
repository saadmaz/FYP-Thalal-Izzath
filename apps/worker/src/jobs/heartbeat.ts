import type { Job } from './types';

// Placeholder until the real jobs (overdue returns, maintenance due, low stock, reader health) land in Phase 6.
export function heartbeatJob(cron: string): Job {
  return {
    name: 'heartbeat',
    cron,
    run: async () => {
      console.log(`[worker] heartbeat ${new Date().toISOString()}`);
    },
  };
}
