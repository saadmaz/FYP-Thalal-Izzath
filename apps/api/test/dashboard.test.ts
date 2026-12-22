import type { Db } from '@fyp/db';
import {
  AUDIT_EXPORT_COLUMNS,
  type AuditPage,
  type DashboardSummary,
  type RackView,
  type ReferenceData,
} from '@fyp/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCsv } from '../src/modules/transfer/csv';
import type { App } from '../src/server';
import { CARD, TAG, TEST_DATABASE_URL, createTestApp, readerAuth, tapKey } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('dashboard, rack, reference and audit', () => {
  let app: App;
  let db: Db;

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  const get = async <T>(url: string) => {
    const res = await app.inject({ method: 'GET', url });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<T>();
  };

  it('summarises the seeded scenario', async () => {
    const s = await get<DashboardSummary>('/v1/dashboard/summary');
    expect(s.assets).toMatchObject({
      total: 7,
      inUse: 3,
      available: 4,
      overdue: 1,
      lentAcrossBusinesses: 1,
    });
    expect(s.stock).toMatchObject({ items: 13, low: 4 });
    expect(s.shelves).toBe(6);
  });

  it('returns the central rack with shelves, bays and contents', async () => {
    const central = await db.site.findFirstOrThrow({ where: { code: 'CENTRAL' } });
    const rack = await get<RackView>(`/v1/sites/${central.id}/rack`);
    const shelves = rack.racks[0]!.shelves;
    expect(shelves.map((s) => s.code)).toEqual(['S01', 'S02', 'S03', 'S04', 'S05', 'S06']);
    const heavy = shelves.at(-1)!;
    expect(heavy.name).toBe('Heavy Equipment');
    expect(heavy.counts.out).toBeGreaterThan(0);
    const codes = heavy.bays.flatMap((b) => b.assets.map((a) => a.equipmentCode));
    expect(codes).toContain('STTPSHRE001');
    const lows = shelves
      .flatMap((s) => s.bays.flatMap((b) => b.stock))
      .filter((l) => l.status !== 'OK');
    expect(lows).toHaveLength(4);
  });

  it('404s for a site outside the organisation', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/sites/00000000-0000-7000-8000-000000000000/rack',
    });
    expect(res.statusCode).toBe(404);
  });

  it('lists reference data', async () => {
    const ref = await get<ReferenceData>('/v1/reference');
    expect(ref.org.slug).toBe('sttps');
    expect(ref.businesses).toHaveLength(3);
    expect(ref.sites.length).toBeGreaterThanOrEqual(5);
    expect(ref.people).toHaveLength(6);
  });

  it('pages through the audit log newest first and filters by person', async () => {
    const tap = await app.inject({
      method: 'POST',
      url: '/v1/taps',
      headers: readerAuth,
      payload: { cardUid: CARD.detail, tagUid: TAG.BUF001, idempotencyKey: tapKey() },
    });
    expect(tap.json().outcome).toBe('CHECKED_OUT');

    const first = await get<AuditPage>('/v1/events?limit=2');
    expect(first.events).toHaveLength(2);
    expect(first.events[0]!.id).toBe(tap.json().eventId);
    expect(first.events[0]!.asset?.equipmentCode).toBe('STTPSBUF001');
    expect(first.nextBefore).toBe(first.events[1]!.id);

    const second = await get<AuditPage>(`/v1/events?limit=2&before=${first.nextBefore}`);
    expect(second.events.map((e) => e.id)).not.toContain(first.events[0]!.id);

    const detail = await db.person.findFirstOrThrow({ where: { displayName: 'Tharindu Gamage' } });
    const mine = await get<AuditPage>(`/v1/events?personId=${detail.id}&type=CHECK_OUT`);
    expect(mine.events.length).toBeGreaterThan(0);
    for (const e of mine.events) {
      expect(e.type).toBe('CHECK_OUT');
      expect([e.toPerson?.id, e.fromPerson?.id]).toContain(detail.id);
    }
  });

  it('downloads the filtered audit log as CSV, oldest first, and as XLSX', async () => {
    const detail = await db.person.findFirstOrThrow({ where: { displayName: 'Tharindu Gamage' } });
    const res = await app.inject({
      method: 'GET',
      url: `/v1/events/export?personId=${detail.id}&type=CHECK_OUT`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toMatch(/audit-log-\d{4}-\d{2}-\d{2}\.csv/);
    const [header, ...rows] = parseCsv(res.body);
    expect(header).toEqual([...AUDIT_EXPORT_COLUMNS]);
    expect(rows.length).toBeGreaterThan(0);
    const col = (name: (typeof AUDIT_EXPORT_COLUMNS)[number]) => header!.indexOf(name);
    for (const r of rows) {
      expect(r[col('type')]).toBe('CHECK_OUT');
      expect(r[col('to_person')]).toBe('Tharindu Gamage');
    }
    const times = rows.map((r) => r[col('occurred_at')]!);
    expect([...times].sort()).toEqual(times);
    expect(rows.some((r) => r[col('equipment_code')] === 'STTPSBUF001')).toBe(true);

    const xlsx = await app.inject({ method: 'GET', url: '/v1/events/export?format=xlsx' });
    expect(xlsx.statusCode).toBe(200);
    expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');
  });

  it('refuses an export without a session', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/events/export',
      headers: { cookie: 'fyp_session=nope' },
    });
    expect(res.statusCode).toBe(401);
  });
});
