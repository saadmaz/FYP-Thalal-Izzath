import { loadConfig } from '@fyp/api/config';
import { buildServer, type App } from '@fyp/api/server';
import { createPrismaClient, type Db } from '@fyp/db';
import { DEV_READER_KEY, DEV_USER_PASSWORD, seedDatabase } from '@fyp/db/seed';
import { migrateDatabase, testDatabaseUrl } from '@fyp/db/testing';
import type { RealtimeHub } from '@fyp/api/realtime/hub';

/**
 * The evaluation database: EVAL_DATABASE_URL, else the test database. It is emptied and
 * reseeded on every run, so it must never be the development or production database.
 */
export function evaluationDatabaseUrl(): string {
  const url = process.env.EVAL_DATABASE_URL ?? testDatabaseUrl();
  if (!url) throw new Error('Set EVAL_DATABASE_URL (or TEST_DATABASE_URL) to a scratch database.');
  if (url === process.env.DATABASE_URL) {
    throw new Error('Refusing to run: the evaluation database must not be DATABASE_URL.');
  }
  return url;
}

export const readerAuth = { authorization: `Bearer ${DEV_READER_KEY}` };

/** A freshly seeded database and the real API, in process, signed in as the owner. */
export async function startSystem(options: { realtime?: RealtimeHub } = {}) {
  const url = evaluationDatabaseUrl();
  migrateDatabase(url);
  const db: Db = createPrismaClient(url);
  await seedDatabase(db);
  const app: App = await buildServer({
    config: loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
    db,
    ...options,
  });
  const login = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: 'owner@sttps.example', password: DEV_USER_PASSWORD },
  });
  if (login.statusCode !== 200) throw new Error(`owner sign-in failed: ${login.body}`);
  const cookie = String(login.headers['set-cookie']).split(';')[0]!;
  const close = async () => {
    await app.close();
    await db.$disconnect();
  };
  return { app, db, url, cookie, close };
}
