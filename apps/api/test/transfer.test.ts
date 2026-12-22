import type { Db } from '@fyp/db';
import { TRANSFER_COLUMNS, type ImportResult, type TransferEntity } from '@fyp/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCsv, toCsv } from '../src/modules/transfer/csv';
import type { App } from '../src/server';
import { TAG, TEST_DATABASE_URL, createTestApp } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('import and export', () => {
  let app: App;
  let db: Db;
  let as: Awaited<ReturnType<typeof createTestApp>>['as'];

  beforeAll(async () => {
    ({ app, db, as } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  const exportFile = async (entity: TransferEntity, format: 'csv' | 'xlsx') => {
    const res = await app.inject({ method: 'GET', url: `/v1/export/${entity}?format=${format}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain(`${entity}-`);
    return res.rawPayload;
  };
  const importFile = async (
    entity: TransferEntity,
    file: Buffer | string,
    {
      format = 'csv',
      commit = false,
      cookie,
    }: { format?: 'csv' | 'xlsx'; commit?: boolean; cookie?: string } = {},
  ) =>
    app.inject({
      method: 'POST',
      url: `/v1/import/${entity}`,
      payload: { format, commit, content: Buffer.from(file).toString('base64') },
      ...(cookie ? { headers: { cookie } } : {}),
    });
  const csvOf = (rows: string[][]) => toCsv(rows);
  const eventCount = () => db.custodyEvent.count();

  describe('round trip', () => {
    for (const entity of ['assets', 'stock', 'people'] as const) {
      for (const format of ['csv', 'xlsx'] as const) {
        it(`re-importing a ${format} export of ${entity} changes nothing`, async () => {
          const before = await eventCount();
          const file = await exportFile(entity, format);
          const res = await importFile(entity, file, { format, commit: true });
          expect(res.statusCode).toBe(200);
          const result = res.json<ImportResult>();
          expect(result.warnings).toEqual([]);
          expect(result.summary).toMatchObject({ create: 0, update: 0, error: 0 });
          expect(result.summary.unchanged).toBeGreaterThan(0);
          expect(await eventCount()).toBe(before);
        });
      }
    }
  });

  describe('assets', () => {
    it('matches on code, previews changes, then applies them with a registration event', async () => {
      const rows = parseCsv((await exportFile('assets', 'csv')).toString('utf8'));
      const header = rows[0]!;
      const hre = rows.find((r) => r[0] === 'STTPSHRE001')!;
      hre[header.indexOf('name')] = 'Hose reel (30 m)';
      const fresh = TRANSFER_COLUMNS.assets.map(() => '');
      Object.assign(fresh, {
        [header.indexOf('code')]: 'STTPSWPM002',
        // Same name as an existing asset: still a new asset, because matching is by code.
        [header.indexOf('name')]: hre[header.indexOf('name')]!.replace(
          'Hose reel',
          'Pressure washer',
        ),
        [header.indexOf('type')]: 'WPM',
        [header.indexOf('owner')]: 'STOPWASH',
        [header.indexOf('home_bay')]: 'CENTRAL:R1/S05/B2',
        [header.indexOf('tags')]: '04:99:88:77:66:55:44',
      });
      const file = csvOf([header, hre, fresh]);

      const preview = (await importFile('assets', file)).json<ImportResult>();
      expect(preview.committed).toBe(false);
      expect(preview.summary).toEqual({ create: 1, update: 1, unchanged: 0, error: 0 });
      expect(preview.rows[0]!.changes).toEqual([
        { field: 'name', from: expect.any(String), to: 'Hose reel (30 m)' },
      ]);
      expect(await db.asset.count({ where: { equipmentCode: 'STTPSWPM002' } })).toBe(0);

      const done = (await importFile('assets', file, { commit: true })).json<ImportResult>();
      expect(done.committed).toBe(true);
      const created = await db.asset.findFirstOrThrow({
        where: { equipmentCode: 'STTPSWPM002' },
        include: { state: { include: { location: true } }, tags: true, events: true },
      });
      expect(created.state?.status).toBe('AVAILABLE');
      expect(created.state?.location?.path).toBe('R1/S05/B2');
      expect(created.tags.map((t) => t.uid)).toEqual(['04998877665544']);
      expect(created.events[0]).toMatchObject({ source: 'IMPORT', type: 'MOVE_LOCATION' });
      expect(
        (await db.asset.findFirstOrThrow({ where: { equipmentCode: 'STTPSHRE001' } })).name,
      ).toBe('Hose reel (30 m)');
    });

    it('reports every problem and applies nothing when any row is wrong', async () => {
      const header = [...TRANSFER_COLUMNS.assets];
      const row = (values: Partial<Record<string, string>>) => header.map((h) => values[h] ?? '');
      const file = csvOf([
        header,
        row({ code: 'STTPSNEW001', name: 'Thing', type: 'NOPE', owner: 'STOPWASH' }),
        row({
          code: 'STTPSNEW002',
          name: 'Lamp',
          type: 'INL',
          owner: 'STOPWASH',
          tags: TAG.HRE001,
        }),
        row({ code: 'STTPSNEW002', name: 'Lamp again', type: 'INL', owner: 'STOPWASH' }),
        row({ code: 'STTPSNEW003', name: 'Fine', type: 'INL', owner: 'STOPWASH' }),
      ]);
      const res = (await importFile('assets', file, { commit: true })).json<ImportResult>();
      expect(res.committed).toBe(false);
      expect(res.summary).toMatchObject({ error: 3, create: 1 });
      const errors = res.rows.flatMap((r) => r.errors).join(' | ');
      expect(errors).toContain('"NOPE" is not a known asset type');
      expect(errors).toContain('belongs to STTPSHRE001');
      expect(errors).toContain('also on row 3');
      expect(await db.asset.count({ where: { equipmentCode: { startsWith: 'STTPSNEW' } } })).toBe(
        0,
      );
    });
  });

  describe('stock', () => {
    it('records a changed quantity as a stock count, and finds an item by barcode', async () => {
      const item = await db.stockItem.findFirstOrThrow({ where: { sku: 'TS-403' } });
      const level = await db.stockLevel.findFirstOrThrow({
        where: { stockItemId: item.id },
        include: { location: { include: { site: true } } },
      });
      const label = `${level.location.site.code}:${level.location.path}`;
      const header = ['sku', 'barcode', 'location', 'qty'];
      const first = await importFile(
        'stock',
        csvOf([header, ['TS-403', '4790000000017', label, String(level.qty + 3)]]),
        { commit: true },
      );
      expect(first.json<ImportResult>().rows[0]!.changes.map((c) => c.field)).toEqual([
        'barcode',
        `qty @ ${label}`,
      ]);
      const event = await db.custodyEvent.findFirstOrThrow({
        where: { stockItemId: item.id },
        orderBy: { occurredAt: 'desc' },
      });
      expect(event).toMatchObject({ type: 'STOCK_ADJUST', qty: 3, source: 'IMPORT' });

      const byBarcode = await importFile(
        'stock',
        csvOf([header, ['', '4790000000017', label, '1']]),
      );
      const row = byBarcode.json<ImportResult>().rows[0]!;
      expect(row.key).toBe(`TS-403 @ ${label}`);
      expect(row.action).toBe('update');
    });
  });

  describe('people and permissions', () => {
    it('adds a person with a card', async () => {
      const file = csvOf([
        [...TRANSFER_COLUMNS.people],
        ['', 'Ruwan Perera', 'Van 3 Technician', 'TANK_SUDDA', 'yes', 'de:ad:be:ef:01'],
      ]);
      const res = (await importFile('people', file, { commit: true })).json<ImportResult>();
      expect(res.summary.create).toBe(1);
      const person = await db.person.findFirstOrThrow({
        where: { displayName: 'Ruwan Perera' },
        include: { credentials: true },
      });
      expect(person.credentials.map((c) => c.uid)).toEqual(['DEADBEEF01']);
    });

    it('lets a manager import stock but not people, and staff import nothing', async () => {
      const manager = await as('manager');
      const staff = await as('staff');
      const stock = csvOf([['sku'], ['TS-403']]);
      const people = csvOf([['id'], ['']]);
      expect((await importFile('stock', stock, manager)).statusCode).toBe(200);
      expect((await importFile('people', people, manager)).statusCode).toBe(403);
      expect((await importFile('stock', stock, staff)).statusCode).toBe(403);
      expect(
        (await app.inject({ method: 'GET', url: '/v1/export/people', headers: staff })).statusCode,
      ).toBe(200);
    });

    it('refuses a file without the key column, or that is not really XLSX', async () => {
      const noKey = await importFile('assets', csvOf([['name'], ['x']]));
      expect(noKey.statusCode).toBe(422);
      expect(noKey.json().code).toBe('MISSING_COLUMN');
      const bad = await importFile('assets', 'not a zip', { format: 'xlsx' });
      expect(bad.statusCode).toBe(422);
      expect(bad.json().code).toBe('BAD_FILE');
    });
  });
});
