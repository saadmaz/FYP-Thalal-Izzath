import type { Db } from '@fyp/db';
import { DEV_USER_PASSWORD } from '@fyp/db/seed';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LoginLimiter } from '../src/modules/auth/login-limiter';
import type { App } from '../src/server';
import { TAG, TEST_DATABASE_URL, USER, createTestApp, readerAuth, signIn, tapKey } from './helpers';

describe('LoginLimiter', () => {
  it('blocks an email after five failures and lifts the block when the window passes', () => {
    let now = 0;
    const limiter = new LoginLimiter(5, 20, 60_000, () => now);
    for (let i = 0; i < 5; i++) limiter.fail('a@x', `10.0.0.${i}`);
    expect(limiter.retryAfter('a@x', '10.0.0.9')).toBe(60);
    expect(limiter.retryAfter('b@x', '10.0.0.9')).toBe(0);
    now = 60_001;
    expect(limiter.retryAfter('a@x', '10.0.0.9')).toBe(0);
  });

  it('blocks an address after many failures across emails', () => {
    const limiter = new LoginLimiter(5, 3, 60_000, () => 0);
    for (const e of ['a', 'b', 'c']) limiter.fail(e, '10.0.0.1');
    expect(limiter.retryAfter('d', '10.0.0.1')).toBeGreaterThan(0);
    expect(limiter.retryAfter('d', '10.0.0.2')).toBe(0);
  });
});

describe.skipIf(!TEST_DATABASE_URL)('auth and roles', () => {
  let app: App;
  let db: Db;
  let as: Awaited<ReturnType<typeof createTestApp>>['as'];
  let ids: Record<string, string>;

  beforeAll(async () => {
    ({ app, db, as } = await createTestApp());
    const assets = await db.asset.findMany({ select: { id: true, equipmentCode: true } });
    ids = Object.fromEntries(assets.map((a) => [a.equipmentCode, a.id]));
  });

  afterAll(async () => {
    await app.close();
  });

  const call = (method: 'GET' | 'POST' | 'PATCH', url: string, cookie: string, payload?: object) =>
    app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  const person = (key: 'van1' | 'detail') =>
    db.user
      .findFirstOrThrow({ where: { email: USER[key === 'van1' ? 'lead' : 'staff'] } })
      .then((u) => u.personId!);

  describe('sessions', () => {
    it('refuses every API route without a session', async () => {
      const res = await call('GET', '/v1/assets', '');
      expect(res.statusCode).toBe(401);
      expect(res.json().code).toBe('AUTH_REQUIRED');
    });

    it('does not accept a reader key in place of a session', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/assets', headers: readerAuth });
      expect(res.statusCode).toBe(401);
    });

    it('rejects a wrong password and an unknown email the same way', async () => {
      for (const email of [USER.manager, 'nobody@sttps.example']) {
        const res = await app.inject({
          method: 'POST',
          url: '/v1/auth/login',
          headers: { cookie: '' },
          payload: { email, password: 'not-the-password' },
        });
        expect(res.statusCode).toBe(401);
        expect(res.json().code).toBe('BAD_CREDENTIALS');
      }
    });

    it('sets an httpOnly cookie and reports role and permissions', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        headers: { cookie: '' },
        payload: { email: 'VAN1@sttps.example', password: DEV_USER_PASSWORD },
      });
      expect(res.statusCode).toBe(200);
      expect(String(res.headers['set-cookie'])).toMatch(/HttpOnly/i);
      const me = res.json();
      expect(me.role).toBe('LEAD');
      expect(me.person.name).toBe('Nimal Ranasinghe');
      expect(me.permissions).toContain('kits.manage');
      expect(me.permissions).not.toContain('admin');
    });

    it('ends the session on logout', async () => {
      const { cookie } = await as('manager');
      expect((await call('GET', '/v1/auth/me', cookie)).statusCode).toBe(200);
      expect((await call('POST', '/v1/auth/logout', cookie)).statusCode).toBe(204);
      expect((await call('GET', '/v1/auth/me', cookie)).statusCode).toBe(401);
    });
  });

  describe('roles', () => {
    it('keeps staff out of admin and check-out, but lets them report a fault', async () => {
      const { cookie } = await as('staff');
      expect((await call('GET', '/v1/admin/users', cookie)).statusCode).toBe(403);
      const out = await call('POST', `/v1/assets/${ids.STTPSWPM001}/actions`, cookie, {
        action: 'CHECK_OUT',
        toPersonId: await person('detail'),
      });
      expect(out.statusCode).toBe(403);
      expect(out.json().code).toBe('FORBIDDEN');

      const fault = await call('POST', `/v1/assets/${ids.STTPSWPM001}/actions`, cookie, {
        action: 'FAULT_REPORTED',
        note: 'Hose split',
      });
      expect(fault.statusCode).toBe(200);
      const report = await db.faultReport.findFirstOrThrow({ where: { assetId: ids.STTPSWPM001 } });
      expect(report.reportedById).toBe(await person('detail'));
    });

    it('lets a lead move their own business equipment and records who did it', async () => {
      const { cookie } = await as('lead');
      const res = await call('POST', `/v1/assets/${ids.STTPSSEP001}/actions`, cookie, {
        action: 'CHECK_OUT',
        toPersonId: await person('van1'),
      });
      expect(res.statusCode).toBe(200);
      const event = await db.custodyEvent.findFirstOrThrow({
        where: { assetId: ids.STTPSSEP001 },
        orderBy: { occurredAt: 'desc' },
        include: { actorUser: true },
      });
      expect(event.actorUser?.email).toBe(USER.lead);
    });

    it("stops a lead acting on another business's equipment", async () => {
      const { cookie } = await as('lead');
      const res = await call('POST', `/v1/assets/${ids.STTPSBUF001}/actions`, cookie, {
        action: 'CHECK_OUT',
        toPersonId: await person('van1'),
      });
      expect(res.statusCode).toBe(403);
      expect(res.json().code).toBe('OUT_OF_SCOPE');
    });

    it('keeps stock movements to managers', async () => {
      const { cookie } = await as('lead');
      const item = await db.stockItem.findFirstOrThrow();
      const bay = await db.storageLocation.findFirstOrThrow();
      const res = await app.inject({
        method: 'POST',
        url: `/v1/stock-items/${item.id}/movements`,
        headers: { cookie },
        payload: { type: 'RECEIVE', locationId: bay.id, qty: 1 },
      });
      expect(res.statusCode).toBe(403);
    });
  });

  describe('admin', () => {
    it('issues a reader key that works for taps until it is rotated', async () => {
      const site = await db.site.findFirstOrThrow({ where: { code: 'CENTRAL' } });
      const created = await app.inject({
        method: 'POST',
        url: '/v1/admin/readers',
        payload: { name: 'Bench reader', siteId: site.id },
      });
      expect(created.statusCode).toBe(201);
      const { apiKey, reader } = created.json();
      expect(reader.hasKey).toBe(true);
      const tap = (key: string) =>
        app.inject({
          method: 'POST',
          url: '/v1/taps',
          headers: { authorization: `Bearer ${key}` },
          payload: { tagUid: TAG.WPM001, idempotencyKey: tapKey() },
        });
      expect((await tap(apiKey)).statusCode).toBe(200);

      const rotated = await app.inject({
        method: 'POST',
        url: `/v1/admin/readers/${reader.id}/key`,
      });
      expect((await tap(apiKey)).statusCode).toBe(401);
      expect((await tap(rotated.json().apiKey)).statusCode).toBe(200);
    });

    it('creates a login, and deactivating it ends its sessions', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/v1/admin/users',
        payload: { email: 'new.lead@sttps.example', password: 'a-long-dev-password', role: 'LEAD' },
      });
      expect(created.statusCode).toBe(201);
      const cookie = await signIn(app, 'new.lead@sttps.example', 'a-long-dev-password');
      expect((await call('GET', '/v1/auth/me', cookie)).statusCode).toBe(200);

      const off = await app.inject({
        method: 'PATCH',
        url: `/v1/admin/users/${created.json().id}`,
        payload: { active: false },
      });
      expect(off.json().active).toBe(false);
      expect((await call('GET', '/v1/auth/me', cookie)).statusCode).toBe(401);
    });

    it('refuses to remove the last owner', async () => {
      const owner = await db.user.findFirstOrThrow({ where: { email: USER.owner } });
      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/admin/users/${owner.id}`,
        payload: { role: 'MANAGER' },
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().code).toBe('LAST_OWNER');
    });

    it('registers a card, refusing a UID that is already a tag', async () => {
      const amal = await db.person.findFirstOrThrow({ where: { displayName: 'Amal Wijesinghe' } });
      const url = `/v1/admin/people/${amal.id}/cards`;
      const clash = await app.inject({ method: 'POST', url, payload: { uid: TAG.HRE001 } });
      expect(clash.statusCode).toBe(409);
      const ok = await app.inject({ method: 'POST', url, payload: { uid: 'de:ad:be:ef' } });
      expect(ok.statusCode).toBe(201);
      expect(ok.json().cards.map((c: { uid: string }) => c.uid)).toContain('DEADBEEF');
    });
  });
});

describe.skipIf(!TEST_DATABASE_URL)('sign-in rate limit', () => {
  it('refuses the right password after five wrong ones', async () => {
    const { app } = await createTestApp();
    const login = (password: string) =>
      app.inject({
        method: 'POST',
        url: '/v1/auth/login',
        headers: { cookie: '' },
        payload: { email: USER.manager, password },
      });
    for (let i = 0; i < 5; i++) expect((await login('wrong-password')).statusCode).toBe(401);
    const blocked = await login(DEV_USER_PASSWORD);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    await app.close();
  });
});
