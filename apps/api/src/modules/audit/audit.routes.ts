import type { Prisma } from '@fyp/db';
import {
  AUDIT_EXPORT_COLUMNS,
  AUDIT_EXPORT_MAX_ROWS,
  AuditExportQuery,
  AuditPage,
  AuditQuery,
} from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { eventViewInclude, toEventView } from '../assets/assets.mapper';
import { HttpError } from '../../plugins/errors';
import { currentUser } from '../../plugins/session';
import { writeTable } from '../transfer/sheet';

const auditInclude = {
  ...eventViewInclude,
  asset: { select: { id: true, equipmentCode: true, name: true } },
  stockItem: { select: { id: true, sku: true, name: true } },
} satisfies Prisma.CustodyEventInclude;

type AuditFilters = Omit<AuditQuery, 'limit' | 'before'>;

/** The audit log's filters as a Prisma where clause, shared by the page and the download. */
function auditWhere(orgId: string, q: AuditFilters): Prisma.CustodyEventWhereInput {
  return {
    orgId,
    ...(q.type && { type: q.type }),
    ...(q.assetId && { assetId: q.assetId }),
    ...(q.stockItemId && { stockItemId: q.stockItemId }),
    ...(q.kitId && { kitId: q.kitId }),
    ...(q.personId && { OR: [{ fromPersonId: q.personId }, { toPersonId: q.personId }] }),
    ...(q.businessId && {
      AND: [
        {
          OR: [
            { forBusinessId: q.businessId },
            { asset: { ownerBusinessId: q.businessId } },
            { stockItem: { ownerBusinessId: q.businessId } },
          ],
        },
      ],
    }),
    ...((q.from || q.to) && {
      occurredAt: {
        ...(q.from && { gte: new Date(q.from) }),
        ...(q.to && { lt: new Date(q.to) }),
      },
    }),
  };
}

const CONTENT_TYPE = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

const iso = (d: Date | null) => (d ? d.toISOString() : '');

export const auditRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/v1/events',
    {
      schema: {
        tags: ['audit'],
        summary: 'Audit log: every custody event, newest first',
        querystring: AuditQuery,
        response: { 200: AuditPage },
      },
    },
    async (request) => {
      const orgId = currentUser(request).orgId;
      const q = request.query;
      const where = auditWhere(orgId, q);
      const rows = await app.db.custodyEvent.findMany({
        where,
        include: auditInclude,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        take: q.limit + 1,
        ...(q.before && { cursor: { id: q.before }, skip: 1 }),
      });
      const page = rows.slice(0, q.limit);
      return {
        events: page.map((e) => ({
          ...toEventView(e),
          asset: e.asset,
          stockItem: e.stockItem,
          qty: e.qty,
        })),
        nextBefore: rows.length > q.limit ? (page.at(-1)?.id ?? null) : null,
      };
    },
  );

  app.get(
    '/v1/events/export',
    {
      schema: {
        tags: ['audit'],
        summary: 'Download the audit log, with the same filters, as CSV or XLSX (oldest first)',
        querystring: AuditExportQuery,
      },
    },
    async (request, reply) => {
      const { orgId } = currentUser(request);
      const { format, ...filters } = request.query;
      const events = await app.db.custodyEvent.findMany({
        where: auditWhere(orgId, filters),
        include: auditInclude,
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
        take: AUDIT_EXPORT_MAX_ROWS + 1,
      });
      if (events.length > AUDIT_EXPORT_MAX_ROWS) {
        throw new HttpError(
          422,
          'TOO_MANY_ROWS',
          `More than ${AUDIT_EXPORT_MAX_ROWS} events match. Narrow the filters or the dates.`,
        );
      }
      const rows = events.map((e) => [
        iso(e.occurredAt),
        iso(e.recordedAt),
        e.type,
        e.source,
        e.asset?.equipmentCode ?? '',
        e.asset?.name ?? '',
        e.stockItem?.sku ?? '',
        e.stockItem?.name ?? '',
        e.qty === null ? '' : String(e.qty),
        e.fromPerson?.displayName ?? '',
        e.toPerson?.displayName ?? '',
        e.fromSite?.name ?? '',
        e.toSite?.name ?? '',
        e.fromLocation?.path ?? '',
        e.toLocation?.path ?? '',
        e.forBusiness?.name ?? '',
        e.reader?.name ?? '',
        iso(e.dueBackAt),
        e.note ?? '',
        e.id,
      ]);
      const file = await writeTable(format, AUDIT_EXPORT_COLUMNS, rows, ['qty']);
      const date = new Date().toISOString().slice(0, 10);
      return reply
        .header('content-type', CONTENT_TYPE[format])
        .header('content-disposition', `attachment; filename="audit-log-${date}.${format}"`)
        .send(file);
    },
  );
};
