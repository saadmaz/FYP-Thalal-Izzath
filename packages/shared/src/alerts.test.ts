import { describe, expect, it } from 'vitest';
import { evaluateAlerts, maintenanceState, nextMaintenanceDue, type AlertInputs } from './alerts';

const NOW = new Date('2027-01-10T12:00:00Z');
const H = 3_600_000;
const D = 24 * H;
const empty: AlertInputs = { overdue: [], maintenance: [], stock: [], faults: [], readers: [] };

describe('evaluateAlerts', () => {
  it('raises nothing when all is well', () => {
    expect(evaluateAlerts(empty, NOW)).toEqual([]);
  });

  it('escalates an overdue return after 24 h, keyed by the checkout event', () => {
    const overdue = [
      {
        assetId: 'a1',
        label: 'Washer',
        holderName: 'Nimal',
        dueBackAt: new Date(NOW.getTime() - 2 * H),
        checkoutEventId: 'e1',
      },
    ];
    const [early] = evaluateAlerts({ ...empty, overdue }, NOW);
    expect(early).toMatchObject({
      type: 'OVERDUE_RETURN',
      severity: 'WARNING',
      dedupeKey: 'overdue:a1:e1',
    });
    const [late] = evaluateAlerts({ ...empty, overdue }, new Date(NOW.getTime() + D));
    expect(late).toMatchObject({ severity: 'CRITICAL', dedupeKey: 'overdue:a1:e1' });
  });

  it('moves maintenance from due to overdue under the same key', () => {
    const plan = {
      assetId: 'a1',
      label: 'Pump',
      planId: 'p1',
      planName: 'Pump service',
      leadDays: 7,
      intervalUses: null,
      usesSince: 0,
      lastRecordId: 'r1',
    };
    const nextDueAt = new Date(NOW.getTime() + 3 * D);
    const [due] = evaluateAlerts({ ...empty, maintenance: [{ ...plan, nextDueAt }] }, NOW);
    const [overdue] = evaluateAlerts(
      { ...empty, maintenance: [{ ...plan, nextDueAt }] },
      new Date(NOW.getTime() + 4 * D),
    );
    expect(due).toMatchObject({ type: 'MAINTENANCE_DUE', severity: 'INFO' });
    expect(overdue).toMatchObject({ type: 'MAINTENANCE_OVERDUE', severity: 'WARNING' });
    expect(overdue!.dedupeKey).toBe(due!.dedupeKey);
  });

  it('raises usage-based maintenance when the use count is reached', () => {
    const [a] = evaluateAlerts(
      {
        ...empty,
        maintenance: [
          {
            assetId: 'a1',
            label: 'Lamp',
            planId: 'p1',
            planName: 'Check',
            leadDays: 7,
            nextDueAt: null,
            intervalUses: 10,
            usesSince: 10,
            lastRecordId: null,
          },
        ],
      },
      NOW,
    );
    expect(a).toMatchObject({ type: 'MAINTENANCE_DUE', dedupeKey: 'maint:a1:p1:uses:none' });
  });

  it('uses the shared stock rule: low is a warning, empty is critical', () => {
    const stock = [
      { stockItemId: 's1', label: 'Gloves', unit: 'Pairs', total: 3, reorderLevel: 3 },
      { stockItemId: 's2', label: 'Shampoo', unit: 'L', total: 0, reorderLevel: 5 },
      { stockItemId: 's3', label: 'Wax', unit: 'Pcs', total: 9, reorderLevel: 2 },
    ];
    expect(
      evaluateAlerts({ ...empty, stock }, NOW).map((a) => [a.stockItemId, a.severity]),
    ).toEqual([
      ['s1', 'WARNING'],
      ['s2', 'CRITICAL'],
    ]);
  });

  it('waits before raising a fault or a silent reader', () => {
    const faults = [
      {
        faultId: 'f1',
        assetId: 'a1',
        label: 'Washer',
        reportedAt: new Date(NOW.getTime() - 2 * H),
        note: 'leaks',
      },
    ];
    const readers = [
      {
        readerId: 'r1',
        name: 'Rack',
        lastSeenAt: new Date(NOW.getTime() - 5 * 60_000),
        createdAt: new Date(0),
      },
    ];
    expect(evaluateAlerts({ ...empty, faults, readers }, NOW)).toEqual([]);
    const later = new Date(NOW.getTime() + D);
    expect(evaluateAlerts({ ...empty, faults, readers }, later).map((a) => a.type)).toEqual([
      'FAULT_OPEN',
      'READER_OFFLINE',
    ]);
  });
});

describe('maintenance dates', () => {
  it('counts from the last service, or from when the asset arrived', () => {
    const since = new Date('2027-01-01T00:00:00Z');
    expect(nextMaintenanceDue(30, null, since)?.toISOString()).toBe('2027-01-31T00:00:00.000Z');
    expect(nextMaintenanceDue(null, null, since)).toBeNull();
    expect(maintenanceState(new Date(NOW.getTime() + 8 * D), 7, NOW)).toBe('OK');
    expect(maintenanceState(new Date(NOW.getTime() + 7 * D), 7, NOW)).toBe('DUE');
    expect(maintenanceState(NOW, 7, NOW)).toBe('OVERDUE');
  });
});
