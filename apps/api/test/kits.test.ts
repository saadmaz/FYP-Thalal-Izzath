import type { Db } from '@fyp/db';
import type { KitActionResponse, KitView, StockItemView } from '@fyp/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/server';
import { CARD, TAG, TEST_DATABASE_URL, createTestApp, readerAuth, tapKey } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('kits', () => {
  let app: App;
  let db: Db;

  // Each test gets a freshly seeded database (and a new app, since the org id changes).
  beforeEach(async () => {
    ({ app, db } = await createTestApp());
  });

  afterEach(async () => {
    await app.close();
  });

  const send = (method: 'POST' | 'DELETE', url: string, payload?: unknown, headers = {}) =>
    app.inject({ method, url, payload: payload as object, headers });
  const ids = async () => {
    const kit = await db.kit.findFirstOrThrow({ where: { name: 'Tank Sudda Van 1 crate' } });
    const asset = (code: string) =>
      db.asset.findFirstOrThrow({ where: { equipmentCode: code } }).then((a) => a.id);
    const stock = (sku: string) =>
      db.stockItem.findFirstOrThrow({ where: { sku } }).then((s) => s.id);
    return {
      kitId: kit.id,
      wpm: await asset('STTPSWPM001'),
      sep: await asset('STTPSSEP001'),
      hre: await asset('STTPSHRE001'),
      foam: await stock('SW-401'),
    };
  };
  const stockOf = async (id: string) =>
    (await app.inject({ method: 'GET', url: `/v1/stock-items/${id}` })).json<StockItemView>();

  async function packedKit() {
    const x = await ids();
    for (const payload of [
      { assetId: x.wpm },
      { assetId: x.sep },
      { stockItemId: x.foam, qty: 3 },
    ]) {
      const res = await send('POST', `/v1/kits/${x.kitId}/lines`, payload);
      expect(res.statusCode, res.body).toBe(200);
    }
    return x;
  }

  it('sends every line out together and keeps the lines (defect #5)', async () => {
    const x = await packedKit();
    const res = await send('POST', `/v1/kits/${x.kitId}/out`, {}, { 'idempotency-key': tapKey() });
    expect(res.statusCode, res.body).toBe(200);
    const { kit, eventIds } = res.json<KitActionResponse>();
    expect(kit.state).toBe('OUT');
    expect(kit.lines).toHaveLength(3);
    expect(eventIds).toHaveLength(3);
    for (const line of kit.lines.filter((l) => l.asset)) {
      expect(line.asset).toMatchObject({
        status: 'IN_USE',
        kitId: x.kitId,
        holder: { name: 'Nimal Ranasinghe' },
      });
    }
    expect((await stockOf(x.foam)).total).toBe(5);
  });

  it('returns everything that went out with the kit, by kit id (defect #4)', async () => {
    const x = await packedKit();
    await send('POST', `/v1/kits/${x.kitId}/out`, {});
    const res = await send('POST', `/v1/kits/${x.kitId}/in`, {
      returns: [{ stockItemId: x.foam, qty: 2 }],
    });
    expect(res.statusCode, res.body).toBe(200);
    const { kit } = res.json<KitActionResponse>();
    expect(kit.state).toBe('READY');
    expect(kit.lines).toHaveLength(3);
    for (const line of kit.lines.filter((l) => l.asset)) {
      expect(line.asset).toMatchObject({ status: 'AVAILABLE', kitId: null, holder: null });
      expect(line.asset!.location?.id).toBe(line.asset!.homeLocation?.id);
    }
    expect((await stockOf(x.foam)).total).toBe(7);
  });

  it('blocks single-asset custody changes while the kit is out', async () => {
    const x = await packedKit();
    await send('POST', `/v1/kits/${x.kitId}/out`, {});
    const tap = await send(
      'POST',
      '/v1/taps',
      { cardUid: CARD.van1, tagUid: TAG.WPM001, idempotencyKey: tapKey() },
      readerAuth,
    );
    expect(tap.json()).toMatchObject({ outcome: 'REJECTED' });
    const action = await send('POST', `/v1/assets/${x.wpm}/actions`, { action: 'CHECK_IN' });
    expect(action.statusCode).toBe(409);
    expect(action.json().code).toBe('IN_KIT');
  });

  it('is all or nothing: one unavailable asset stops the whole kit', async () => {
    const x = await packedKit();
    await send('POST', `/v1/kits/${x.kitId}/lines`, { assetId: x.hre }); // HRE001 is out already
    const res = await send('POST', `/v1/kits/${x.kitId}/out`, {});
    expect(res.statusCode).toBe(409);
    expect(res.json().message).toContain('STTPSHRE001');
    const kit = (await app.inject({ method: 'GET', url: `/v1/kits/${x.kitId}` })).json<KitView>();
    expect(kit.state).toBe('READY');
    expect(kit.lines.find((l) => l.asset?.id === x.wpm)?.asset?.status).toBe('AVAILABLE');
    expect((await stockOf(x.foam)).total).toBe(8);
  });

  it('rejects too much stock without issuing any', async () => {
    const x = await ids();
    await send('POST', `/v1/kits/${x.kitId}/lines`, { assetId: x.wpm });
    await send('POST', `/v1/kits/${x.kitId}/lines`, { stockItemId: x.foam, qty: 50 });
    const res = await send('POST', `/v1/kits/${x.kitId}/out`, {});
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('INSUFFICIENT_STOCK');
    expect((await db.assetState.findUniqueOrThrow({ where: { assetId: x.wpm } })).status).toBe(
      'AVAILABLE',
    );
  });

  it('replays a retried send-out instead of failing or acting twice', async () => {
    const x = await packedKit();
    const key = tapKey();
    const first = await send('POST', `/v1/kits/${x.kitId}/out`, {}, { 'idempotency-key': key });
    const again = await send('POST', `/v1/kits/${x.kitId}/out`, {}, { 'idempotency-key': key });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ replayed: true, eventIds: first.json().eventIds });
    expect((await stockOf(x.foam)).total).toBe(5);
  });

  it('keeps an asset in one kit at a time and freezes lines while out', async () => {
    const x = await packedKit();
    const other = await db.kit.findFirstOrThrow({ where: { name: 'Katubedda Outlet crate' } });
    const dup = await send('POST', `/v1/kits/${other.id}/lines`, { assetId: x.wpm });
    expect(dup.json().code).toBe('ALREADY_IN_KIT');
    await send('POST', `/v1/kits/${x.kitId}/out`, {});
    const frozen = await send('POST', `/v1/kits/${x.kitId}/lines`, { stockItemId: x.foam, qty: 1 });
    expect(frozen.json().code).toBe('KIT_NOT_READY');
  });

  it('does not accept more stock back than went out', async () => {
    const x = await packedKit();
    await send('POST', `/v1/kits/${x.kitId}/out`, {});
    const res = await send('POST', `/v1/kits/${x.kitId}/in`, {
      returns: [{ stockItemId: x.foam, qty: 4 }],
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('RETURN_EXCEEDS_ISSUED');
  });

  it('creates and deletes a kit that never went out', async () => {
    const created = await send('POST', '/v1/kits', { name: 'Spare crate' });
    expect(created.statusCode).toBe(201);
    const del = await send('DELETE', `/v1/kits/${created.json().id}`);
    expect(del.statusCode).toBe(204);
  });
});
