import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type Db } from '../src/index';
import { ASSETS, STOCK_ITEMS } from '../src/seed/data';
import { seedDatabase } from '../src/seed/seed';
import { TEST_DATABASE_URL } from './env';

const NOW = new Date('2026-06-01T08:00:00Z');

describe.skipIf(!TEST_DATABASE_URL)('seeded reference scenario', () => {
  let db: Db;

  beforeAll(async () => {
    db = createPrismaClient(TEST_DATABASE_URL);
    await seedDatabase(db, NOW);
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it('gives every asset exactly one state, pointing at its own latest event', async () => {
    const assets = await db.asset.findMany({
      include: { state: { include: { lastEvent: true } } },
    });
    expect(assets).toHaveLength(ASSETS.length);
    for (const asset of assets) {
      expect(asset.state, asset.equipmentCode).not.toBeNull();
      expect(asset.state?.lastEvent?.assetId).toBe(asset.id);
      const latest = await db.custodyEvent.findFirst({
        where: { assetId: asset.id },
        orderBy: { occurredAt: 'desc' },
      });
      expect(asset.state?.lastEventId).toBe(latest?.id);
    }
  });

  it('keeps assets in use with a holder, a site and a due-back time, and none on a shelf', async () => {
    const inUse = await db.assetState.findMany({ where: { status: 'IN_USE' } });
    expect(inUse).toHaveLength(ASSETS.filter((a) => a.scenario.kind !== 'in_store').length);
    for (const s of inUse) {
      expect(s.holderPersonId).not.toBeNull();
      expect(s.siteId).not.toBeNull();
      expect(s.locationId).toBeNull();
      expect(s.dueBackAt).not.toBeNull();
    }
  });

  it('separates owner, user and location for a cross-venture loan', async () => {
    const nano = await db.asset.findFirstOrThrow({
      where: { equipmentCode: 'STTPSNPO001' },
      include: {
        ownerBusiness: true,
        state: { include: { usingBusiness: true, holderPerson: true, site: true } },
      },
    });
    expect(nano.ownerBusiness.code).toBe('POLISH_STATION');
    expect(nano.state?.usingBusiness?.code).toBe('STOPWASH');
    expect(nano.state?.site?.code).toBe('KATUBEDDA');
    expect(nano.state?.holderPerson?.displayName).toBeTruthy();
  });

  it('includes one overdue return for the alert scenarios', async () => {
    const overdue = await db.assetState.count({
      where: { status: 'IN_USE', dueBackAt: { lt: NOW } },
    });
    expect(overdue).toBe(1);
  });

  it('matches every stock level to the sum of its stock events', async () => {
    const levels = await db.stockLevel.findMany();
    expect(levels).toHaveLength(STOCK_ITEMS.length);
    for (const level of levels) {
      const [received, issued, adjusted] = await Promise.all(
        [
          { type: 'STOCK_RECEIVE' as const, toLocationId: level.locationId },
          { type: 'STOCK_ISSUE' as const, fromLocationId: level.locationId },
          { type: 'STOCK_ADJUST' as const, toLocationId: level.locationId },
        ].map((where) =>
          db.custodyEvent.aggregate({
            where: { stockItemId: level.stockItemId, ...where },
            _sum: { qty: true },
          }),
        ),
      );
      const expected =
        (received?._sum.qty ?? 0) - (issued?._sum.qty ?? 0) + (adjusted?._sum.qty ?? 0);
      expect(level.qty).toBe(expected);
    }
  });

  it('gives every person an active NFC card and every asset an active tag', async () => {
    const people = await db.person.findMany({ include: { credentials: true } });
    expect(people.every((p) => p.credentials.some((c) => c.active))).toBe(true);
    const tags = await db.tag.count({ where: { active: true } });
    expect(tags).toBe(ASSETS.length);
  });

  it('can be run twice (it resets first)', async () => {
    await seedDatabase(db, NOW);
    expect(await db.organisation.count()).toBe(1);
    expect(await db.asset.count()).toBe(ASSETS.length);
  });
});
