import type { Db } from '@fyp/db';
import type { StockItemView } from '@fyp/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/server';
import { TEST_DATABASE_URL, createTestApp, tapKey } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('stock movements', () => {
  let app: App;
  let db: Db;
  let item: StockItemView;
  let bay: string;

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
    const row = await db.stockItem.findFirstOrThrow({ where: { sku: 'SW-401' } });
    item = (await app.inject({ method: 'GET', url: `/v1/stock-items/${row.id}` })).json();
    bay = item.levels[0]!.location.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const move = (payload: object, key = tapKey()) =>
    app.inject({
      method: 'POST',
      url: `/v1/stock-items/${item.id}/movements`,
      payload,
      headers: { 'idempotency-key': key },
    });

  it('lists items with one derived status', async () => {
    const list = (await app.inject({ method: 'GET', url: '/v1/stock-items' })).json<
      StockItemView[]
    >();
    expect(list).toHaveLength(13);
    expect(list.filter((i) => i.status !== 'OK')).toHaveLength(4);
  });

  it('issues, receives and counts, recording each change', async () => {
    const issued = await move({ type: 'ISSUE', locationId: bay, qty: 5 });
    expect(issued.json().item).toMatchObject({ total: 3, status: 'LOW' });
    const received = await move({ type: 'RECEIVE', locationId: bay, qty: 10 });
    expect(received.json().item.total).toBe(13);
    const counted = await move({ type: 'ADJUST', locationId: bay, countedQty: 12 });
    expect(counted.json().item.total).toBe(12);
    const event = await db.custodyEvent.findUniqueOrThrow({
      where: { id: counted.json().eventId },
    });
    expect(event).toMatchObject({ type: 'STOCK_ADJUST', qty: -1 });
    const same = await move({ type: 'ADJUST', locationId: bay, countedQty: 12 });
    expect(same.json().eventId).toBeNull();
  });

  it('never issues more than is there', async () => {
    const res = await move({ type: 'ISSUE', locationId: bay, qty: 1000 });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('INSUFFICIENT_STOCK');
  });

  it('records a retried movement once', async () => {
    const key = tapKey();
    const first = await move({ type: 'RECEIVE', locationId: bay, qty: 1 }, key);
    const again = await move({ type: 'RECEIVE', locationId: bay, qty: 1 }, key);
    expect(again.json()).toMatchObject({ replayed: true, eventId: first.json().eventId });
    expect(again.json().item.total).toBe(first.json().item.total);
  });

  it('rejects a location from outside the organisation', async () => {
    const res = await move({
      type: 'RECEIVE',
      locationId: '00000000-0000-7000-8000-000000000000',
      qty: 1,
    });
    expect(res.statusCode).toBe(422);
  });
});
