import { schedule } from 'node-cron';
import { loadConfig } from './config';
import { heartbeatJob } from './jobs/heartbeat';
import type { Job } from './jobs/types';

const config = loadConfig();
const jobs: Job[] = [heartbeatJob(config.WORKER_HEARTBEAT_CRON)];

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
    void Promise.all(tasks.map((t) => t.stop())).then(() => process.exit(0));
  });
}
