import { createPrismaClient, type Db } from '@fyp/db';
import { DEV_READER_KEY, DEV_USER_PASSWORD, cardUid, seedDatabase, tagUid } from '@fyp/db/seed';
import type { InjectOptions } from 'fastify';
import { testDatabaseUrl } from '@fyp/db/testing';
import { loadConfig } from '../src/config';
import { OutboxMailer } from '../src/lib/mailer';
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

export const USER = {
  owner: 'owner@sttps.example',
  manager: 'store@sttps.example',
  lead: 'van1@sttps.example',
  staff: 'detail@sttps.example',
} as const;
export type TestUser = keyof typeof USER;

/** Signs in and returns a `cookie` header value for the session. */
export async function signIn(app: App, email: string, password = DEV_USER_PASSWORD) {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email, password },
    headers: { cookie: '' },
  });
  if (res.statusCode !== 200) throw new Error(`sign-in failed for ${email}: ${res.body}`);
  const setCookie = String(res.headers['set-cookie']);
  return setCookie.split(';')[0]!;
}

export interface TestApp {
  app: App;
  db: Db;
  /** The owner's session cookie, which app.inject sends unless a request carries its own. */
  cookie: string;
  /** Session cookie for one of the seeded users. */
  as: (user: TestUser) => Promise<{ cookie: string }>;
  /** Every email the API has sent. */
  outbox: OutboxMailer['sent'];
}

/**
 * Builds the API against a freshly seeded test database, signed in as the owner: every
 * app.inject without its own cookie or authorization header carries the owner's session.
 * Pass `cookie: ''` to send a request with no session.
 */
export async function createTestApp(): Promise<TestApp> {
  const db = createPrismaClient(TEST_DATABASE_URL);
  await seedDatabase(db);
  const mailer = new OutboxMailer();
  const app = await buildServer({
    config: loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
    db,
    mailer,
  });
  app.addHook('onClose', async () => {
    await db.$disconnect();
  });
  const cookie = await signIn(app, USER.owner);
  const inject = app.inject.bind(app) as (opts: InjectOptions) => ReturnType<App['inject']>;
  // Only the object form is used in the tests.
  (app as unknown as { inject: typeof inject }).inject = (opts: InjectOptions) => {
    const headers = (opts.headers ?? {}) as Record<string, string>;
    if ('cookie' in headers || 'authorization' in headers) return inject(opts);
    return inject({ ...opts, headers: { ...headers, cookie } });
  };
  return {
    app,
    db,
    cookie,
    outbox: mailer.sent,
    as: async (user) => ({ cookie: await signIn(app, USER[user]) }),
  };
}

let tapCounter = 0;
export const tapKey = () => `test-tap-${Date.now()}-${++tapCounter}`;
