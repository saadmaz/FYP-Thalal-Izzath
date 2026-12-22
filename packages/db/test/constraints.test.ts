import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type Db } from '../src/index';
import { seedDatabase } from '../src/seed/seed';
import { TEST_DATABASE_URL } from './env';

describe.skipIf(!TEST_DATABASE_URL)('database integrity rules', () => {
  let db: Db;
  let orgId: string;

  beforeAll(async () => {
    db = createPrismaClient(TEST_DATABASE_URL);
    ({ orgId } = await seedDatabase(db));
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  describe('custody_events is append-only', () => {
    it('rejects UPDATE', async () => {
      const event = await db.custodyEvent.findFirstOrThrow();
      await expect(
        db.custodyEvent.update({ where: { id: event.id }, data: { note: 'edited' } }),
      ).rejects.toThrow(/append-only/);
    });

    it('rejects DELETE', async () => {
      const event = await db.custodyEvent.findFirstOrThrow();
      await expect(db.custodyEvent.delete({ where: { id: event.id } })).rejects.toThrow(
        /append-only/,
      );
    });

    it('allows inserting new events', async () => {
      const asset = await db.asset.findFirstOrThrow();
      const created = await db.custodyEvent.create({
        data: {
          orgId,
          type: 'MOVE_LOCATION',
          occurredAt: new Date(),
          assetId: asset.id,
          source: 'SYSTEM',
        },
      });
      expect(created.id).toBeTruthy();
    });

    it('rejects a stock issue without a positive quantity', async () => {
      const item = await db.stockItem.findFirstOrThrow();
      await expect(
        db.custodyEvent.create({
          data: {
            orgId,
            type: 'STOCK_ISSUE',
            occurredAt: new Date(),
            stockItemId: item.id,
            qty: 0,
            source: 'WEB',
          },
        }),
      ).rejects.toThrow(/custody_events_stock_qty/);
    });

    it('rejects an event about an asset and a stock item at once', async () => {
      const [asset, item] = await Promise.all([
        db.asset.findFirstOrThrow(),
        db.stockItem.findFirstOrThrow(),
      ]);
      await expect(
        db.custodyEvent.create({
          data: {
            orgId,
            type: 'MOVE_LOCATION',
            occurredAt: new Date(),
            assetId: asset.id,
            stockItemId: item.id,
            source: 'WEB',
          },
        }),
      ).rejects.toThrow(/custody_events_single_subject/);
    });

    it('records a repeated idempotency key only once', async () => {
      const asset = await db.asset.findFirstOrThrow();
      const data = {
        orgId,
        type: 'MOVE_LOCATION' as const,
        occurredAt: new Date(),
        assetId: asset.id,
        source: 'NFC_READER' as const,
        idempotencyKey: 'reader-1:tap-42',
      };
      await db.custodyEvent.create({ data });
      await expect(db.custodyEvent.create({ data })).rejects.toThrow();
    });
  });

  it('rejects an asset in use without a holder', async () => {
    const state = await db.assetState.findFirstOrThrow({ where: { status: 'AVAILABLE' } });
    await expect(
      db.assetState.update({
        where: { assetId: state.assetId },
        data: { status: 'IN_USE', holderPersonId: null },
      }),
    ).rejects.toThrow(/asset_states_in_use_has_holder/);
  });

  it('rejects negative stock', async () => {
    const level = await db.stockLevel.findFirstOrThrow();
    await expect(
      db.stockLevel.update({
        where: {
          stockItemId_locationId: { stockItemId: level.stockItemId, locationId: level.locationId },
        },
        data: { qty: -1 },
      }),
    ).rejects.toThrow(/stock_levels_qty_non_negative/);
  });

  it('rejects a kit line that holds nothing', async () => {
    const kit = await db.kit.findFirstOrThrow();
    await expect(db.kitLine.create({ data: { kitId: kit.id } })).rejects.toThrow(
      /kit_lines_single_item/,
    );
  });

  it('rejects a maintenance plan with no interval', async () => {
    const type = await db.assetType.findFirstOrThrow();
    await expect(
      db.maintenancePlan.create({ data: { orgId, name: 'No interval', assetTypeId: type.id } }),
    ).rejects.toThrow(/maintenance_plans_interval/);
  });

  it('rejects a maintenance plan with two targets', async () => {
    const [type, asset] = await Promise.all([
      db.assetType.findFirstOrThrow(),
      db.asset.findFirstOrThrow(),
    ]);
    await expect(
      db.maintenancePlan.create({
        data: { orgId, name: 'Both', assetTypeId: type.id, assetId: asset.id, intervalDays: 30 },
      }),
    ).rejects.toThrow(/maintenance_plans_target/);
  });
});
