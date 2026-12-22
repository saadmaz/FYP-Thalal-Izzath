import type { Db } from '@fyp/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/server';
import { CARD, TAG, TEST_DATABASE_URL, createTestApp, readerAuth, tapKey } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('phone taps and tag enrolment', () => {
  let app: App;
  let db: Db;
  let as: Awaited<ReturnType<typeof createTestApp>>['as'];
  let site: Record<string, string>;
  let asset: Record<string, string>;

  beforeAll(async () => {
    ({ app, db, as } = await createTestApp());
    const [sites, assets] = await Promise.all([db.site.findMany(), db.asset.findMany()]);
    site = Object.fromEntries(sites.map((s) => [s.code, s.id]));
    asset = Object.fromEntries(assets.map((a) => [a.equipmentCode, a.id]));
  });

  afterAll(async () => {
    await app.close();
  });

  const mobileTap = (cookie: string, tagUid: string, siteId = site.VAN1!, key = tapKey()) =>
    app.inject({
      method: 'POST',
      url: '/v1/taps/mobile',
      headers: { cookie },
      payload: { tagUid, siteId, idempotencyKey: key },
    });

  describe('POST /v1/taps/mobile', () => {
    it('checks out to the signed-in person, accepting the Web NFC spelling of the UID', async () => {
      const { cookie } = await as('lead');
      const webNfc = TAG.WPM001.match(/../g)!.join(':').toLowerCase();
      const res = await mobileTap(cookie, webNfc);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ outcome: 'CHECKED_OUT', replayed: false });

      const event = await db.custodyEvent.findFirstOrThrow({
        where: { assetId: asset.STTPSWPM001 },
        orderBy: { occurredAt: 'desc' },
        include: { toPerson: true, actorUser: true, toSite: true },
      });
      expect(event.source).toBe('MOBILE_WEB_NFC');
      expect(event.toPerson?.displayName).toBe('Nimal Ranasinghe');
      expect(event.actorUser?.email).toBe('van1@sttps.example');
      expect(event.toSite?.code).toBe('VAN1');
    });

    it('records a retried phone tap once', async () => {
      const { cookie } = await as('lead');
      const key = tapKey();
      const first = await mobileTap(cookie, TAG.WPM001, site.CENTRAL, key);
      expect(first.json().outcome).toBe('CHECKED_IN');
      const again = await mobileTap(cookie, TAG.WPM001, site.CENTRAL, key);
      expect(again.json()).toMatchObject({ outcome: 'CHECKED_IN', replayed: true });
    });

    it('needs a login linked to a person', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/taps/mobile',
        payload: { tagUid: TAG.SEP001, siteId: site.CENTRAL, idempotencyKey: tapKey() },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('NO_LINKED_PERSON');
    });

    it('reports an unregistered tag', async () => {
      const { cookie } = await as('staff');
      const res = await mobileTap(cookie, '04AABBCCDDEEFF');
      expect(res.json().outcome).toBe('UNKNOWN_TAG');
    });
  });

  describe('tag enrolment', () => {
    const attach = (assetId: string, uid: string, cookie?: string) =>
      app.inject({
        method: 'POST',
        url: `/v1/assets/${assetId}/tags`,
        payload: { uid },
        ...(cookie ? { headers: { cookie } } : {}),
      });

    it('attaches a new tag that a reader then recognises, and retires it', async () => {
      const res = await attach(asset.STTPSBUF001!, '04:11:22:33:44:55:66');
      expect(res.statusCode).toBe(201);
      const tag = res.json().tags.find((t: { uid: string }) => t.uid === '04112233445566');
      expect(tag.active).toBe(true);

      const info = await app.inject({
        method: 'POST',
        url: '/v1/taps',
        headers: readerAuth,
        payload: { tagUid: '04112233445566', idempotencyKey: tapKey() },
      });
      expect(info.json().outcome).toBe('INFO');

      const retired = await app.inject({ method: 'POST', url: `/v1/tags/${tag.id}/retire` });
      expect(retired.json().tags.find((t: { id: string }) => t.id === tag.id).active).toBe(false);
      const after = await app.inject({
        method: 'POST',
        url: '/v1/taps',
        headers: readerAuth,
        payload: { tagUid: '04112233445566', idempotencyKey: tapKey() },
      });
      expect(after.json().outcome).toBe('UNKNOWN_TAG');
    });

    it('refuses a UID that is a staff card or another asset tag', async () => {
      const card = await attach(asset.STTPSBUF001!, CARD.van1);
      expect(card.statusCode).toBe(409);
      const other = await attach(asset.STTPSBUF001!, TAG.HRE001);
      expect(other.statusCode).toBe(409);
      expect(other.json().message).toContain('STTPSHRE001');
    });

    it('keeps enrolment to owners and managers', async () => {
      const { cookie } = await as('lead');
      expect((await attach(asset.STTPSSEP001!, '04998877665544', cookie)).statusCode).toBe(403);
    });
  });
});
