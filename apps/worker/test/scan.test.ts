import { createPrismaClient, type Db } from '@fyp/db';
import { seedDatabase } from '@fyp/db/seed';
import { testDatabaseUrl } from '@fyp/db/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { scanAlerts } from '../src/alerts/scan';

const url = testDatabaseUrl();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe.skipIf(!url)('alert scan', () => {
  const db: Db = createPrismaClient(url);
  let now: Date;

  beforeEach(async () => {
    now = new Date();
    await seedDatabase(db, now);
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  const open = () =>
    db.alert.findMany({ where: { status: { not: 'RESOLVED' } }, orderBy: { dedupeKey: 'asc' } });
  const count = async (type: string) => (await open()).filter((a) => a.type === type).length;
  const at = (ms: number) => new Date(now.getTime() + ms);

  it('raises the seeded scenario once, and a second run changes nothing', async () => {
    const [first] = await scanAlerts(db, now);
    expect(await count('OVERDUE_RETURN')).toBe(1);
    expect(await count('MAINTENANCE_DUE')).toBe(1); // WPM001, serviced 26 of 30 days ago
    expect(await count('MAINTENANCE_OVERDUE')).toBe(1); // SEP001, 70 of 60 days
    expect(await count('LOW_STOCK')).toBe(4);
    expect(await count('READER_OFFLINE')).toBe(0);
    expect(first!.created).toBe(7);

    const [second] = await scanAlerts(db, now);
    expect(second).toMatchObject({ created: 0, updated: 0, reopened: 0, resolved: 0 });
    expect(await db.alert.count()).toBe(7);
  });

  it('escalates in place after a time jump instead of duplicating', async () => {
    await scanAlerts(db, now);
    const before = await open();
    await scanAlerts(db, at(5 * DAY));
    const after = await open();

    // INL001 was already overdue: same alert, now critical. Others may have become overdue too.
    const inl = await db.asset.findFirstOrThrow({ where: { equipmentCode: 'STTPSINL001' } });
    const isInl = (a: { type: string; assetId: string | null }) =>
      a.type === 'OVERDUE_RETURN' && a.assetId === inl.id;
    const overdue = after.find(isInl)!;
    expect(overdue.severity).toBe('CRITICAL');
    expect(overdue.id).toBe(before.find(isInl)!.id);
    // WPM001 has gone from due to overdue under the same key.
    const wpm = await db.asset.findFirstOrThrow({ where: { equipmentCode: 'STTPSWPM001' } });
    const wpmAlerts = after.filter((a) => a.assetId === wpm.id);
    expect(wpmAlerts).toHaveLength(1);
    expect(wpmAlerts[0]!.type).toBe('MAINTENANCE_OVERDUE');
    // The reader has been silent for days.
    expect(await count('READER_OFFLINE')).toBe(1);
  });

  it('resolves alerts on its own when the cause is fixed, and reopens if it returns', async () => {
    await scanAlerts(db, now);
    const sep = await db.asset.findFirstOrThrow({ where: { equipmentCode: 'STTPSSEP001' } });
    const record = await db.maintenanceRecord.create({
      data: { assetId: sep.id, status: 'DONE', performedAt: now, notes: 'Serviced' },
    });
    const [run] = await scanAlerts(db, at(HOUR));
    expect(run!.resolved).toBe(1);
    expect((await open()).some((a) => a.assetId === sep.id)).toBe(false);

    // Undo the service: the same alert comes back rather than a new one.
    await db.maintenanceRecord.delete({ where: { id: record.id } });
    const [again] = await scanAlerts(db, at(2 * HOUR));
    expect(again!.reopened).toBe(1);
  });

  it('keeps an acknowledged alert acknowledged until it gets worse', async () => {
    await scanAlerts(db, now);
    const overdue = (await open()).find((a) => a.type === 'OVERDUE_RETURN')!;
    await db.alert.update({
      where: { id: overdue.id },
      data: { status: 'ACKNOWLEDGED', acknowledgedAt: now },
    });
    await scanAlerts(db, at(HOUR));
    expect((await db.alert.findUniqueOrThrow({ where: { id: overdue.id } })).status).toBe(
      'ACKNOWLEDGED',
    );
    await scanAlerts(db, at(2 * DAY));
    expect((await db.alert.findUniqueOrThrow({ where: { id: overdue.id } })).status).toBe('OPEN');
  });

  it('raises a fault that stays open too long', async () => {
    const wpm = await db.asset.findFirstOrThrow({ where: { equipmentCode: 'STTPSWPM001' } });
    await db.faultReport.create({ data: { assetId: wpm.id, note: 'Pump leaks', reportedAt: now } });
    await scanAlerts(db, at(HOUR));
    expect(await count('FAULT_OPEN')).toBe(0);
    await scanAlerts(db, at(25 * HOUR));
    expect(await count('FAULT_OPEN')).toBe(1);
  });
});
