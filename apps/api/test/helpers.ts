import { createPrismaClient, type Db } from '@fyp/db';
import { DEV_READER_KEY, cardUid, seedDatabase, tagUid } from '@fyp/db/seed';
import { testDatabaseUrl } from '@fyp/db/testing';
import { loadConfig } from '../src/config';
import { buildServer, type App } from '../src/server';

export const TEST_DATABASE_URL = testDatabaseUrl();

export const readerAuth = { authorization: `Bearer ${DEV_READER_KEY}` };

/** Seeded NFC identifiers (see packages/db/src/seed/data.ts for the order). */
export const CARD = {
  store: cardUid(1),
  outlet: cardUid(2),
  van1: cardUid(3),
  detail: cardUid(4),
  van2: cardUid(5),
  polish: cardUid(6),
} as const;
export const TAG = {
  HRE001: tagUid(1),
  WPM001: tagUid(2),
  SEP001: tagUid(3),
  INL001: tagUid(4),
  BUF001: tagUid(5),
  RPM001: tagUid(6),
  NPO001: tagUid(7),
} as const;

/** Builds the API against a freshly seeded test database. */
export async function createTestApp(): Promise<{ app: App; db: Db }> {
  const db = createPrismaClient(TEST_DATABASE_URL);
  await seedDatabase(db);
  const app = await buildServer({
    config: loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
    db,
  });
  app.addHook('onClose', async () => {
    await db.$disconnect();
  });
  return { app, db };
}

let tapCounter = 0;
export const tapKey = () => `test-tap-${Date.now()}-${++tapCounter}`;
