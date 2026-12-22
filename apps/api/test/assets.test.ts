import type { Db } from '@fyp/db';
import type { AssetDetail, AssetSummary, CustodyEventView } from '@fyp/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/server';
import { TEST_DATABASE_URL, createTestApp } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('/v1/assets', () => {
  let app: App;
  let db: Db;
  let ids: Record<string, string>;
  let people: Record<string, string>;
  let businesses: Record<string, string>;

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
    const [assets, persons, bizs] = await Promise.all([
      db.asset.findMany(),
      db.person.findMany(),
      db.business.findMany(),
    ]);
    ids = Object.fromEntries(assets.map((a) => [a.equipmentCode, a.id]));
    people = Object.fromEntries(persons.map((p) => [p.displayName.split(' ')[0]!, p.id]));
    businesses = Object.fromEntries(bizs.map((b) => [b.code, b.id]));
  });

  afterAll(async () => {
    await app.close();
  });

  const get = <T>(url: string) =>
    app.inject({ method: 'GET', url }).then((r) => ({ status: r.statusCode, body: r.json() as T }));
  const act = (code: string, payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: `/v1/assets/${ids[code]}/actions`, payload });

  describe('listing', () => {
    it('lists every asset with its state', async () => {
      const { body } = await get<AssetSummary[]>('/v1/assets');
      expect(body).toHaveLength(7);
      const nano = body.find((a) => a.equipmentCode === 'STTPSNPO001')!;
      expect(nano.owner.code).toBe('POLISH_STATION');
      expect(nano.usingBusiness?.code).toBe('STOPWASH');
      expect(nano.site?.code).toBe('KATUBEDDA');
    });

    it('filters by status, overdue and search text', async () => {
      expect((await get<AssetSummary[]>('/v1/assets?status=IN_USE')).body).toHaveLength(3);
      const overdue = (await get<AssetSummary[]>('/v1/assets?overdue=true')).body;
      expect(overdue.map((a) => a.equipmentCode)).toEqual(['STTPSINL001']);
      expect(overdue[0]?.overdue).toBe(true);
      const polishers = (await get<AssetSummary[]>('/v1/assets?q=polish')).body;
      expect(polishers.map((a) => a.assetType.code).sort()).toEqual(['BUF', 'NPO', 'RPM']);
    });

    it('rejects an unknown status', async () => {
      expect((await get('/v1/assets?status=LOST')).status).toBe(400);
    });
  });

  describe('detail and history', () => {
    it('returns tags and the actions allowed now', async () => {
      const { body } = await get<AssetDetail>(`/v1/assets/${ids.STTPSSEP001}`);
      expect(body.tags).toHaveLength(1);
      expect(body.availableActions).toEqual(expect.arrayContaining(['CHECK_OUT', 'LEND']));
      expect(body.availableActions).not.toContain('CHECK_IN');
    });

    it('returns 404 for an unknown asset', async () => {
      const { status } = await get('/v1/assets/01890000-0000-7000-8000-000000000000');
      expect(status).toBe(404);
    });

    it('returns history newest first, ending with the registration', async () => {
      const { body } = await get<CustodyEventView[]>(`/v1/assets/${ids.STTPSHRE001}/history`);
      expect(body.map((e) => e.type)).toEqual(['CHECK_OUT', 'MOVE_LOCATION']);
      expect(body[0]?.toPerson?.name).toBe('Nimal Ranasinghe');
      expect(body[1]?.toLocation?.path).toBe('R1/S06/A1');
    });

    it('pages back through history', async () => {
      const first = await get<CustodyEventView[]>(`/v1/assets/${ids.STTPSHRE001}/history?limit=1`);
      const next = await get<CustodyEventView[]>(
        `/v1/assets/${ids.STTPSHRE001}/history?limit=1&before=${first.body[0]!.id}`,
      );
      expect(next.body.map((e) => e.type)).toEqual(['MOVE_LOCATION']);
    });
  });

  describe('actions', () => {
    it('lends across ventures and returns the loan to its home bay', async () => {
      const lend = await act('STTPSRPM001', {
        action: 'LEND',
        toPersonId: people.Nimal,
        forBusinessId: businesses.TANK_SUDDA,
        dueBackAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
      expect(lend.statusCode).toBe(200);
      const lent = lend.json().asset as AssetDetail;
      expect(lent.owner.code).toBe('POLISH_STATION');
      expect(lent.usingBusiness?.code).toBe('TANK_SUDDA');
      expect(lent.availableActions).toContain('RETURN_LEND');

      const back = await act('STTPSRPM001', { action: 'RETURN_LEND' });
      expect(back.statusCode).toBe(200);
      const returned = back.json().asset as AssetDetail;
      expect(returned.status).toBe('AVAILABLE');
      expect(returned.location?.path).toBe('R1/S05/B2');
    });

    it('refuses to lend an asset to its own business', async () => {
      const res = await act('STTPSSEP001', {
        action: 'LEND',
        toPersonId: people.Nimal,
        forBusinessId: businesses.TANK_SUDDA,
        dueBackAt: new Date().toISOString(),
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('SAME_BUSINESS');
    });

    it('refuses to check out an asset that is already out', async () => {
      const res = await act('STTPSHRE001', { action: 'CHECK_OUT', toPersonId: people.Amal });
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('INVALID_TRANSITION');
    });

    it('rejects references from outside the organisation', async () => {
      const res = await act('STTPSSEP001', {
        action: 'CHECK_OUT',
        toPersonId: '01890000-0000-7000-8000-000000000000',
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().code).toBe('UNKNOWN_PERSON');
    });

    it('rejects an unknown action', async () => {
      expect((await act('STTPSSEP001', { action: 'STEAL' })).statusCode).toBe(400);
    });

    it('runs the fault and repair cycle', async () => {
      // The overdue lamp is reported faulty while out, handed back, repaired and shelved.
      for (const [payload, status] of [
        [{ action: 'FAULT_REPORTED', note: 'Beam flickers' }, 'FAULTY'],
        [{ action: 'CHECK_IN' }, 'FAULTY'],
        [{ action: 'SENT_FOR_REPAIR' }, 'IN_REPAIR'],
        [{ action: 'REPAIRED' }, 'AVAILABLE'],
      ] as const) {
        const res = await act('STTPSINL001', payload);
        expect(res.statusCode, JSON.stringify(payload)).toBe(200);
        expect((res.json().asset as AssetDetail).status).toBe(status);
      }
      const history = await get<CustodyEventView[]>(`/v1/assets/${ids.STTPSINL001}/history`);
      expect(history.body[3]?.note).toBe('Beam flickers');
    });

    it('applies an Idempotency-Key once', async () => {
      const headers = { 'idempotency-key': 'web-test-key-0001' };
      const payload = { action: 'FAULT_REPORTED' };
      const url = `/v1/assets/${ids.STTPSSEP001}/actions`;
      const first = await app.inject({ method: 'POST', url, headers, payload });
      const second = await app.inject({ method: 'POST', url, headers, payload });
      expect(first.json().replayed).toBe(false);
      expect(second.statusCode).toBe(200);
      expect(second.json()).toMatchObject({ replayed: true, eventId: first.json().eventId });
    });
  });
});
