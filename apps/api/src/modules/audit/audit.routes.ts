import type { Prisma } from '@fyp/db';
import { AuditPage, AuditQuery } from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { eventViewInclude, toEventView } from '../assets/assets.mapper';
import { currentUser } from '../../plugins/session';

const auditInclude = {
  ...eventViewInclude,
  asset: { select: { id: true, equipmentCode: true, name: true } },
  stockItem: { select: { id: true, sku: true, name: true } },
} satisfies Prisma.CustodyEventInclude;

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
      const where: Prisma.CustodyEventWhereInput = {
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
};
