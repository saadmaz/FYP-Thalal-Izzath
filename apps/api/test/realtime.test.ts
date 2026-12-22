import { loadConfig } from '../src/config';
import { RealtimeHub } from '../src/realtime/hub';
import { PgListener } from '../src/realtime/pg-listener';
import { buildServer, type App } from '../src/server';
import { createPrismaClient } from '@fyp/db';
import { seedDatabase } from '@fyp/db/seed';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CARD, TAG, TEST_DATABASE_URL, USER, readerAuth, signIn, tapKey } from './helpers';

/** Reads SSE frames from a fetch body until `predicate` matches one. */
async function nextEvent(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  predicate: (event: string, data: unknown) => boolean,
): Promise<{ event: string; data: unknown }> {
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw new Error('stream ended');
    buffer += decoder.decode(value, { stream: true });
    let end: number;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = /^event: (.*)$/m.exec(frame)?.[1];
      const data = /^data: (.*)$/m.exec(frame)?.[1];
      if (event && data) {
        const parsed: unknown = JSON.parse(data);
        if (predicate(event, parsed)) return { event, data: parsed };
      }
    }
  }
}

describe.skipIf(!TEST_DATABASE_URL)('GET /v1/realtime', () => {
  let app: App;
  let listener: PgListener;
  let base: string;
  let cookie: string;

  beforeAll(async () => {
    const db = createPrismaClient(TEST_DATABASE_URL);
    await seedDatabase(db);
    const realtime = new RealtimeHub();
    app = await buildServer({
      config: loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
      db,
      realtime,
    });
    listener = new PgListener(TEST_DATABASE_URL!, realtime, app.log);
    await listener.start();
    app.addHook('onClose', async () => {
      await listener.stop();
      await db.$disconnect();
    });
    base = await app.listen({ host: '127.0.0.1', port: 0 });
    cookie = await signIn(app, USER.owner);
  });

  afterAll(async () => {
    await app.close();
  });

  it('streams asset.changed after a committed tap', async () => {
    const controller = new AbortController();
    const res = await fetch(`${base}/v1/realtime`, {
      signal: controller.signal,
      headers: { cookie },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();

    const tap = await app.inject({
      method: 'POST',
      url: '/v1/taps',
      headers: readerAuth,
      payload: { cardUid: CARD.detail, tagUid: TAG.BUF001, idempotencyKey: tapKey() },
    });
    expect(tap.json().outcome).toBe('CHECKED_OUT');

    const { event, data } = await nextEvent(reader, (e) => e === 'asset.changed');
    expect(event).toBe('asset.changed');
    expect(data).toMatchObject({ type: 'asset.changed', eventType: 'CHECK_OUT' });
    expect((data as { assetId: string }).assetId).toBe(tap.json().assetId);
    controller.abort();
  });

  it('sends nothing for a rejected tap', async () => {
    const controller = new AbortController();
    const res = await fetch(`${base}/v1/realtime`, {
      signal: controller.signal,
      headers: { cookie },
    });
    const reader = res.body!.getReader();

    // Unknown card: rejected before any custody change.
    await app.inject({
      method: 'POST',
      url: '/v1/taps',
      headers: readerAuth,
      payload: { cardUid: '04FFFFFFFF', tagUid: TAG.RPM001, idempotencyKey: tapKey() },
    });
    // Then a real change, which must be the first asset event we see.
    const ok = await app.inject({
      method: 'POST',
      url: '/v1/taps',
      headers: readerAuth,
      payload: { cardUid: CARD.polish, tagUid: TAG.RPM001, idempotencyKey: tapKey() },
    });
    expect(ok.json().outcome).toBe('CHECKED_OUT');
    const { data } = await nextEvent(reader, (e) => e === 'asset.changed');
    expect((data as { assetId: string }).assetId).toBe(ok.json().assetId);
    controller.abort();
  });
});
