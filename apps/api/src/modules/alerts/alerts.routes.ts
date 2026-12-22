import type { Prisma } from '@fyp/db';
import { AlertListQuery, AlertView, ApiError } from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError, notFound } from '../../plugins/errors';
import { notify } from '../custody/custody.service';
import { currentUser, requirePermission } from '../../plugins/session';

const alertInclude = {
  asset: { select: { id: true, equipmentCode: true, name: true } },
  stockItem: { select: { id: true, sku: true, name: true } },
  reader: { select: { id: true, name: true } },
} satisfies Prisma.AlertInclude;

type AlertRow = Prisma.AlertGetPayload<{ include: typeof alertInclude }>;

const SEVERITY_ORDER = { CRITICAL: 0, WARNING: 1, INFO: 2 } as const;

function toAlertView(a: AlertRow): AlertView {
  return {
    id: a.id,
    type: a.type,
    severity: a.severity,
    status: a.status,
    title: a.title,
    detail: a.detail,
    asset: a.asset,
    stockItem: a.stockItem,
    reader: a.reader,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
    acknowledgedAt: a.acknowledgedAt?.toISOString() ?? null,
    resolvedAt: a.resolvedAt?.toISOString() ?? null,
  };
}

/**
 * Alerts are raised and resolved by the worker (HANDOFF §6.4). People acknowledge them; an alert
 * closes itself once its cause is fixed, so there is no manual "resolve".
 */
export const alertRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/v1/alerts',
    {
      schema: {
        tags: ['alerts'],
        summary: 'Alerts, most severe and newest first',
        querystring: AlertListQuery,
        response: { 200: z.array(AlertView) },
      },
    },
    async (request) => {
      const orgId = currentUser(request).orgId;
      const { status, limit } = request.query;
      const rows = await app.db.alert.findMany({
        where: {
          orgId,
          status: status === 'active' ? { in: ['OPEN', 'ACKNOWLEDGED'] } : status,
        },
        include: alertInclude,
        orderBy: [{ updatedAt: 'desc' }],
        take: limit,
      });
      return rows
        .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
        .map(toAlertView);
    },
  );

  app.post(
    '/v1/alerts/:id/ack',
    {
      schema: {
        tags: ['alerts'],
        summary: 'Acknowledge an alert (it stays listed until its cause is fixed)',
        params: z.object({ id: z.uuid() }),
        response: { 200: AlertView, 404: ApiError, 409: ApiError },
      },
    },
    async (request) => {
      const orgId = requirePermission(request, 'alerts.ack').orgId;
      const alert = await app.db.alert.findFirst({ where: { id: request.params.id, orgId } });
      if (!alert) throw notFound('Alert');
      if (alert.status === 'RESOLVED') {
        throw new HttpError(409, 'ALERT_RESOLVED', 'This alert is already resolved.');
      }
      const updated = await app.db.$transaction(async (tx) => {
        const row = await tx.alert.update({
          where: { id: alert.id },
          data: { status: 'ACKNOWLEDGED', acknowledgedAt: alert.acknowledgedAt ?? new Date() },
          include: alertInclude,
        });
        await notify(tx, {
          type: 'alert.changed',
          orgId,
          alertId: row.id,
          at: new Date().toISOString(),
        });
        return row;
      });
      return toAlertView(updated);
    },
  );
};
