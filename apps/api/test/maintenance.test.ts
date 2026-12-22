import type { Db } from '@fyp/db';
import type { AlertView, MaintenanceDueItem } from '@fyp/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { App } from '../src/server';
import { TEST_DATABASE_URL, createTestApp } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('maintenance, faults and alerts', () => {
  let app: App;
  let db: Db;

  beforeEach(async () => {
    ({ app, db } = await createTestApp());
  });

  afterEach(async () => {
    await app.close();
  });

  const asset = (code: string) => db.asset.findFirstOrThrow({ where: { equipmentCode: code } });
  const post = (url: string, payload: object = {}) => app.inject({ method: 'POST', url, payload });

  it('lists service status with overdue first', async () => {
    const rows = (await app.inject({ method: 'GET', url: '/v1/maintenance/due' })).json<
      MaintenanceDueItem[]
    >();
    expect(rows).toHaveLength(7);
    expect(rows[0]).toMatchObject({ asset: { equipmentCode: 'STTPSSEP001' }, state: 'OVERDUE' });
    expect(rows[1]).toMatchObject({ asset: { equipmentCode: 'STTPSWPM001' }, state: 'DUE' });
  });

  it('records a service, moves the due date and resolves the maintenance alert', async () => {
    const sep = await asset('STTPSSEP001');
    const plan = await db.maintenancePlan.findFirstOrThrow({
      where: { assetTypeId: sep.assetTypeId },
    });
    const org = await db.organisation.findFirstOrThrow();
    await db.alert.create({
      data: {
        orgId: org.id,
        type: 'MAINTENANCE_OVERDUE',
        severity: 'WARNING',
        dedupeKey: `maint:${sep.id}:${plan.id}:2026-12-12`,
        title: 'Pump overdue',
        assetId: sep.id,
      },
    });
    const res = await post('/v1/maintenance/records', {
      assetId: sep.id,
      planId: plan.id,
      notes: 'Seals replaced',
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(res.json().resolvedAlerts).toBe(1);

    const rows = (await app.inject({ method: 'GET', url: '/v1/maintenance/due' })).json<
      MaintenanceDueItem[]
    >();
    expect(rows.find((r) => r.asset.id === sep.id)?.state).toBe('OK');
  });

  it('rejects a plan that does not apply and a future date', async () => {
    const wpm = await asset('STTPSWPM001');
    const other = await db.maintenancePlan.findFirstOrThrow({
      where: { NOT: { assetTypeId: wpm.assetTypeId } },
    });
    expect(
      (await post('/v1/maintenance/records', { assetId: wpm.id, planId: other.id })).statusCode,
    ).toBe(422);
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect(
      (await post('/v1/maintenance/records', { assetId: wpm.id, performedAt: future })).statusCode,
    ).toBe(422);
  });

  it('opens a fault report on FAULT_REPORTED and closes it on REPAIRED', async () => {
    const wpm = await asset('STTPSWPM001');
    const fault = await post(`/v1/assets/${wpm.id}/actions`, {
      action: 'FAULT_REPORTED',
      note: 'Pump leaks',
    });
    expect(fault.statusCode, fault.body).toBe(200);
    const open = await db.faultReport.findFirstOrThrow({ where: { assetId: wpm.id } });
    expect(open).toMatchObject({ note: 'Pump leaks', resolvedAt: null });

    const repaired = await post(`/v1/assets/${wpm.id}/actions`, {
      action: 'REPAIRED',
      note: 'New seal',
    });
    expect(repaired.statusCode, repaired.body).toBe(200);
    const closed = await db.faultReport.findUniqueOrThrow({ where: { id: open.id } });
    expect(closed.resolvedAt).not.toBeNull();
    expect(closed.resolutionNote).toBe('New seal');
  });

  it('acknowledges an alert but never resolves one by hand', async () => {
    const org = await db.organisation.findFirstOrThrow();
    const alert = await db.alert.create({
      data: {
        orgId: org.id,
        type: 'LOW_STOCK',
        severity: 'WARNING',
        dedupeKey: 'stock:test',
        title: 'Low',
      },
    });
    const ack = await post(`/v1/alerts/${alert.id}/ack`);
    expect(ack.json<AlertView>()).toMatchObject({ status: 'ACKNOWLEDGED' });
    const list = (await app.inject({ method: 'GET', url: '/v1/alerts' })).json<AlertView[]>();
    expect(list.map((a) => a.id)).toContain(alert.id);

    await db.alert.update({
      where: { id: alert.id },
      data: { status: 'RESOLVED', resolvedAt: new Date() },
    });
    expect((await post(`/v1/alerts/${alert.id}/ack`)).statusCode).toBe(409);
    const active = (await app.inject({ method: 'GET', url: '/v1/alerts' })).json<AlertView[]>();
    expect(active.map((a) => a.id)).not.toContain(alert.id);
  });
});
