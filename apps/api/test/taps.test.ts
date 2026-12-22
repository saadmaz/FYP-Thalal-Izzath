import type { Db } from '@fyp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/server';
import { CARD, TAG, TEST_DATABASE_URL, createTestApp, readerAuth, tapKey } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('POST /v1/taps', () => {
  let app: App;
  let db: Db;

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  const tap = (body: Record<string, unknown>, headers: Record<string, string> = readerAuth) =>
    app.inject({ method: 'POST', url: '/v1/taps', headers, payload: body });

  const stateOf = (code: string) =>
    db.asset.findFirstOrThrow({
      where: { equipmentCode: code },
      include: {
        state: { include: { holderPerson: true, usingBusiness: true, location: true } },
        ownerBusiness: true,
      },
    });

  describe('authentication', () => {
    it('rejects a request without a reader key', async () => {
      const res = await tap({ tagUid: TAG.WPM001, idempotencyKey: tapKey() }, {});
      expect(res.statusCode).toBe(401);
      expect(res.json().code).toBe('READER_AUTH_REQUIRED');
    });

    it('rejects an unknown reader key', async () => {
      const res = await tap(
        { tagUid: TAG.WPM001, idempotencyKey: tapKey() },
        { authorization: 'Bearer rdr_not_a_real_key' },
      );
      expect(res.statusCode).toBe(401);
    });

    it('records when the reader was last seen', async () => {
      await tap({ tagUid: TAG.WPM001, idempotencyKey: tapKey() });
      const reader = await db.reader.findFirstOrThrow();
      expect(reader.lastSeenAt).not.toBeNull();
    });
  });

  it('reports an unknown tag', async () => {
    const res = await tap({
      cardUid: CARD.store,
      tagUid: '04FFFFFFFFFFFF',
      idempotencyKey: tapKey(),
    });
    expect(res.json().outcome).toBe('UNKNOWN_TAG');
  });

  it('reports an unknown card and records nothing', async () => {
    const before = await db.custodyEvent.count();
    const res = await tap({
      cardUid: '04EEEEEEEEEEEE',
      tagUid: TAG.WPM001,
      idempotencyKey: tapKey(),
    });
    expect(res.json().outcome).toBe('UNKNOWN_CARD');
    expect(await db.custodyEvent.count()).toBe(before);
  });

  it('treats a tag tap without a card as an information request', async () => {
    const res = await tap({ tagUid: TAG.HRE001, idempotencyKey: tapKey() });
    expect(res.json()).toMatchObject({ outcome: 'INFO' });
    expect(res.json().message).toMatch(/in use, held by/);
  });

  it('runs a full check-out → handover → check-in cycle', async () => {
    // A STOPWASH outlet specialist takes a TANK SUDDA washer: owner and user now differ.
    const out = await tap({ cardUid: CARD.outlet, tagUid: TAG.WPM001, idempotencyKey: tapKey() });
    expect(out.statusCode).toBe(200);
    expect(out.json().outcome).toBe('CHECKED_OUT');
    let washer = await stateOf('STTPSWPM001');
    expect(washer.state?.status).toBe('IN_USE');
    expect(washer.state?.holderPerson?.displayName).toBe('Amal Wijesinghe');
    expect(washer.ownerBusiness.code).toBe('TANK_SUDDA');
    expect(washer.state?.usingBusiness?.code).toBe('STOPWASH');
    const dueInHours = (washer.state!.dueBackAt!.getTime() - Date.now()) / 3_600_000;
    expect(dueInHours).toBeGreaterThan(11.9);
    expect(dueInHours).toBeLessThan(12.1);

    const handover = await tap({
      cardUid: CARD.van1,
      tagUid: TAG.WPM001,
      idempotencyKey: tapKey(),
    });
    expect(handover.json().outcome).toBe('TRANSFERRED');
    washer = await stateOf('STTPSWPM001');
    expect(washer.state?.holderPerson?.displayName).toBe('Nimal Ranasinghe');
    expect(washer.state?.usingBusiness?.code).toBe('TANK_SUDDA');

    const back = await tap({ cardUid: CARD.van1, tagUid: TAG.WPM001, idempotencyKey: tapKey() });
    expect(back.json().outcome).toBe('CHECKED_IN');
    washer = await stateOf('STTPSWPM001');
    expect(washer.state?.status).toBe('AVAILABLE');
    expect(washer.state?.holderPersonId).toBeNull();
    expect(washer.state?.location?.path).toBe('R1/S06/A2'); // back in its home bay

    const events = await db.custodyEvent.findMany({
      where: { assetId: washer.id, source: 'NFC_READER' },
      orderBy: { occurredAt: 'asc' },
    });
    expect(events.map((e) => e.type)).toEqual(['CHECK_OUT', 'TRANSFER', 'CHECK_IN']);
    expect(events.every((e) => e.readerId)).toBe(true);
  });

  it('records a retried tap only once', async () => {
    const key = tapKey();
    const first = await tap({ cardUid: CARD.detail, tagUid: TAG.RPM001, idempotencyKey: key });
    const countAfterFirst = await db.custodyEvent.count();
    const second = await tap({ cardUid: CARD.detail, tagUid: TAG.RPM001, idempotencyKey: key });

    expect(first.json()).toMatchObject({ outcome: 'CHECKED_OUT', replayed: false });
    expect(second.json()).toMatchObject({
      outcome: 'CHECKED_OUT',
      replayed: true,
      eventId: first.json().eventId,
    });
    expect(await db.custodyEvent.count()).toBe(countAfterFirst);
  });

  it('records exactly one of two simultaneous check-outs', async () => {
    const before = await db.custodyEvent.count({
      where: { asset: { equipmentCode: 'STTPSSEP001' } },
    });
    const [a, b] = await Promise.all([
      tap({ cardUid: CARD.van1, tagUid: TAG.SEP001, idempotencyKey: tapKey() }),
      tap({ cardUid: CARD.van2, tagUid: TAG.SEP001, idempotencyKey: tapKey() }),
    ]);
    const outcomes = [a, b].map((r) => (r.statusCode === 200 ? r.json().outcome : r.statusCode));
    expect(outcomes.filter((o) => o === 'CHECKED_OUT')).toHaveLength(1);
    const after = await db.custodyEvent.count({
      where: { asset: { equipmentCode: 'STTPSSEP001' } },
    });
    // The loser either conflicts (409) or, if it ran after the winner, becomes a handover.
    expect(after - before).toBe(outcomes.includes(409) ? 1 : 2);
  });

  it('refuses to hand out an asset that is in repair', async () => {
    const buffer = await stateOf('STTPSBUF001');
    for (const action of ['FAULT_REPORTED', 'SENT_FOR_REPAIR']) {
      const res = await app.inject({
        method: 'POST',
        url: `/v1/assets/${buffer.id}/actions`,
        payload: { action },
      });
      expect(res.statusCode).toBe(200);
    }
    const res = await tap({ cardUid: CARD.polish, tagUid: TAG.BUF001, idempotencyKey: tapKey() });
    expect(res.json()).toMatchObject({ outcome: 'REJECTED' });
    expect(res.json().message).toMatch(/repair/);
  });

  it('rejects malformed taps', async () => {
    const res = await tap({ cardUid: CARD.store });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('VALIDATION');
  });
});
