import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/server';
import { CARD, TAG, TEST_DATABASE_URL, createTestApp, readerAuth, tapKey } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('POST /v1/scans', () => {
  let app: App;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  const scan = (body: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/v1/scans', headers: readerAuth, payload: body });

  it('identifies a staff card', async () => {
    const res = await scan({ uid: CARD.detail.toLowerCase(), idempotencyKey: tapKey() });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ kind: 'CARD', personName: expect.any(String) });
  });

  it('handles a tag with the session card as a tap', async () => {
    const res = await scan({
      uid: TAG.WPM001,
      sessionCardUid: CARD.detail,
      idempotencyKey: tapKey(),
    });
    expect(res.json()).toMatchObject({ kind: 'TAG', outcome: 'CHECKED_OUT' });
  });

  it('shows info for a tag without a session', async () => {
    const res = await scan({ uid: TAG.WPM001, idempotencyKey: tapKey() });
    expect(res.json()).toMatchObject({ kind: 'TAG', outcome: 'INFO' });
  });

  it('reports an unregistered uid', async () => {
    const res = await scan({ uid: '04DEADBEEF', idempotencyKey: tapKey() });
    expect(res.json().kind).toBe('UNKNOWN');
  });
});
