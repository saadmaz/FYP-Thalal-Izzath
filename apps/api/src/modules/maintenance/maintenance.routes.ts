import {
  ApiError,
  MaintenanceDueItem,
  MaintenanceRecordRequest,
  lastServiceFor,
  maintenanceState,
  nextMaintenanceDue,
  planApplies,
} from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError, notFound } from '../../plugins/errors';
import { notify } from '../custody/custody.service';
import { References } from '../references';
import { currentUser, requirePermission } from '../../plugins/session';

const STATE_ORDER = { OVERDUE: 0, DUE: 1, OK: 2 } as const;

export const maintenanceRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/v1/maintenance/due',
    {
      schema: {
        tags: ['maintenance'],
        summary: 'Service status of every asset under a plan, overdue first',
        response: { 200: z.array(MaintenanceDueItem) },
      },
    },
    async (request) => {
      const orgId = currentUser(request).orgId;
      const now = new Date();
      const [plans, assets, records] = await Promise.all([
        app.db.maintenancePlan.findMany({ where: { orgId, active: true } }),
        app.db.asset.findMany({
          where: { orgId, NOT: { state: { status: 'RETIRED' } } },
          select: { id: true, equipmentCode: true, name: true, assetTypeId: true, createdAt: true },
          orderBy: { equipmentCode: 'asc' },
        }),
        app.db.maintenanceRecord.findMany({
          where: { status: 'DONE', asset: { orgId }, performedAt: { not: null } },
          select: { assetId: true, planId: true, performedAt: true },
          orderBy: { performedAt: 'desc' },
        }),
      ]);
      const rows: MaintenanceDueItem[] = [];
      for (const asset of assets) {
        for (const plan of plans.filter((p) => planApplies(p, asset))) {
          const last = lastServiceFor(records, asset.id, plan.id);
          const nextDueAt = nextMaintenanceDue(
            plan.intervalDays,
            last?.performedAt ?? null,
            asset.createdAt,
          );
          rows.push({
            asset: { id: asset.id, equipmentCode: asset.equipmentCode, name: asset.name },
            plan: { id: plan.id, name: plan.name, intervalDays: plan.intervalDays },
            lastDoneAt: last?.performedAt?.toISOString() ?? null,
            nextDueAt: nextDueAt?.toISOString() ?? null,
            state: maintenanceState(nextDueAt, plan.leadDays, now),
          });
        }
      }
      return rows.sort(
        (a, b) =>
          STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
          (a.nextDueAt ?? '9').localeCompare(b.nextDueAt ?? '9'),
      );
    },
  );

  app.post(
    '/v1/maintenance/records',
    {
      schema: {
        tags: ['maintenance'],
        summary: 'Record a completed service',
        description:
          'Any maintenance alert for this asset and plan is resolved straight away; the next worker run would do the same.',
        body: MaintenanceRecordRequest,
        response: {
          201: z.object({ id: z.string(), resolvedAlerts: z.number().int() }),
          404: ApiError,
          422: ApiError,
        },
      },
    },
    async (request, reply) => {
      const user = requirePermission(request, 'maintenance.record');
      const orgId = user.orgId;
      const body = request.body;
      const asset = await app.db.asset.findFirst({ where: { id: body.assetId, orgId } });
      if (!asset) throw notFound('Asset');
      if (body.planId) {
        const plan = await app.db.maintenancePlan.findFirst({ where: { id: body.planId, orgId } });
        if (!plan || !planApplies(plan, asset)) {
          throw new HttpError(422, 'UNKNOWN_PLAN', 'That plan does not apply to this asset.');
        }
      }
      const performedById = body.performedById
        ? (await new References(app.db, orgId).person(body.performedById)).id
        : user.personId;
      const performedAt = body.performedAt ? new Date(body.performedAt) : new Date();
      if (performedAt.getTime() > Date.now() + 60_000) {
        throw new HttpError(422, 'FUTURE_DATE', 'A service cannot be recorded in the future.');
      }

      const result = await app.db.$transaction(async (tx) => {
        const record = await tx.maintenanceRecord.create({
          data: {
            assetId: asset.id,
            planId: body.planId ?? null,
            status: 'DONE',
            performedAt,
            performedById,
            notes: body.notes ?? null,
          },
        });
        const prefix = body.planId ? `maint:${asset.id}:${body.planId}:` : `maint:${asset.id}:`;
        const open = await tx.alert.findMany({
          where: { orgId, status: { not: 'RESOLVED' }, dedupeKey: { startsWith: prefix } },
          select: { id: true },
        });
        for (const { id } of open) {
          await tx.alert.update({
            where: { id },
            data: { status: 'RESOLVED', resolvedAt: new Date() },
          });
          await notify(tx, {
            type: 'alert.changed',
            orgId,
            alertId: id,
            at: new Date().toISOString(),
          });
        }
        return { id: record.id, resolvedAlerts: open.length };
      });
      return reply.code(201).send(result);
    },
  );
};
