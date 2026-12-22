import { createPrismaClient } from '@fyp/db';
import { loadConfig } from './config';
import { RealtimeHub } from './realtime/hub';
import { PgListener } from './realtime/pg-listener';
import { buildServer } from './server';

const config = loadConfig();
if (!config.DATABASE_URL) throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');
const db = createPrismaClient(config.DATABASE_URL);
const realtime = new RealtimeHub();
const app = await buildServer({ config, db, realtime });
const listener = new PgListener(config.DATABASE_URL, realtime, app.log);
await listener.start();
app.addHook('onClose', async () => {
  await listener.stop();
  await db.$disconnect();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'shutting down');
    void app.close().then(() => process.exit(0));
  });
}

try {
  await app.listen({ host: config.API_HOST, port: config.API_PORT });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
