import { createPrismaClient } from '@fyp/db';
import { loadConfig } from './config';
import { buildServer } from './server';

const config = loadConfig();
const db = createPrismaClient(config.DATABASE_URL);
const app = await buildServer({ config, db });
app.addHook('onClose', async () => {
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
