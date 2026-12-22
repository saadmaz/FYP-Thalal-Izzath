// One alert pass, optionally at a simulated time, for demos and evaluation:
//   pnpm --filter @fyp/worker scan -- --now 2027-02-01T09:00:00Z
import { createPrismaClient } from '@fyp/db';
import { parseArgs } from 'node:util';
import { loadConfig, thresholdsOf } from './config';
import { scanAlerts } from './alerts/scan';

const { values } = parseArgs({ options: { now: { type: 'string' } } });
const now = values.now ? new Date(values.now) : new Date();
if (Number.isNaN(now.getTime())) throw new Error(`Invalid --now: ${values.now}`);

const config = loadConfig();
const db = createPrismaClient(config.DATABASE_URL);
try {
  console.table(await scanAlerts(db, now, thresholdsOf(config)));
} finally {
  await db.$disconnect();
}
