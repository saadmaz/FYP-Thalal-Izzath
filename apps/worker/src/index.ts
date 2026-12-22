import { schedule } from 'node-cron';
import { createPrismaClient } from '@fyp/db';
import { loadConfig, thresholdsOf } from './config';
import { alertsJob } from './jobs/alerts';
import type { Job } from './jobs/types';

const config = loadConfig();
const db = createPrismaClient(config.DATABASE_URL);
const jobs: Job[] = [alertsJob(db, config.ALERTS_CRON, thresholdsOf(config))];

const tasks = jobs.map((job) =>
  schedule(
    job.cron,
    async () => {
      try {
        await job.run();
      } catch (err) {
        console.error(`[worker] job ${job.name} failed`, err);
      }
    },
    // noOverlap: a slow run is skipped rather than stacked on top of the previous one.
    { name: job.name, noOverlap: true },
  ),
);

console.log(`[worker] started ${jobs.length} job(s): ${jobs.map((j) => j.name).join(', ')}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    console.log(`[worker] ${signal} received, stopping jobs`);
    void Promise.all(tasks.map((t) => t.stop()))
      .then(() => db.$disconnect())
      .then(() => process.exit(0));
  });
}
