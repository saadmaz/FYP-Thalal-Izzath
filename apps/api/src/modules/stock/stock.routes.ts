import { Prisma } from '@fyp/db';
import { ApiError, StockItemView, StockMovementRequest, StockMovementResponse } from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError } from '../../plugins/errors';
import { References } from '../references';
import {
  applyStockMovementInTx,
  loadStockItem,
  stockItemInclude,
  toStockItemView,
} from './stock.service';
import { currentUser, requirePermission } from '../../plugins/session';

const IdParams = z.object({ id: z.uuid() });

export const stockRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/v1/stock-items',
    {
      schema: {
        tags: ['stock'],
        summary: 'Consumable stock items with levels per location and derived status',
        querystring: z.object({ q: z.string().trim().min(1).max(100).optional() }),
        response: { 200: z.array(StockItemView) },
      },
    },
    async (request) => {
      const orgId = currentUser(request).orgId;
      const { q } = request.query;
      const items = await app.db.stockItem.findMany({
        where: {
          orgId,
          ...(q && {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
              { barcode: q },
            ],
          }),
        },
        include: stockItemInclude,
        orderBy: { sku: 'asc' },
      });
      return items.map(toStockItemView);
    },
  );

  app.get(
    '/v1/stock-items/:id',
    {
      schema: {
        tags: ['stock'],
        summary: 'One stock item',
        params: IdParams,
        response: { 200: StockItemView, 404: ApiError },
      },
    },
    async (request) =>
      toStockItemView(await loadStockItem(app.db, currentUser(request).orgId, request.params.id)),
  );

  app.post(
    '/v1/stock-items/:id/movements',
    {
      schema: {
        tags: ['stock'],
        summary: 'Issue, receive or count stock at one location',
        params: IdParams,
        headers: z.object({ 'idempotency-key': z.string().min(8).max(128).optional() }),
        body: StockMovementRequest,
        response: { 200: StockMovementResponse, 404: ApiError, 409: ApiError, 422: ApiError },
      },
    },
    async (request) => {
      const user = requirePermission(request, 'stock.move');
      const orgId = user.orgId;
      const body = request.body;
      const key = request.headers['idempotency-key'] ?? null;
      await loadStockItem(app.db, orgId, request.params.id);

      if (key) {
        const existing = await app.db.custodyEvent.findUnique({ where: { idempotencyKey: key } });
        if (existing) {
          if (existing.stockItemId !== request.params.id) {
            throw new HttpError(
              409,
              'IDEMPOTENCY_KEY_REUSED',
              'This idempotency key was used for something else.',
            );
          }
          const item = await loadStockItem(app.db, orgId, request.params.id);
          return { item: toStockItemView(item), eventId: existing.id, replayed: true };
        }
      }

      const refs = new References(app.db, orgId);
      const toPersonId =
        body.type === 'ISSUE' && body.toPersonId ? (await refs.person(body.toPersonId)).id : null;
      const toSiteId =
        body.type === 'ISSUE' && body.toSiteId ? await refs.site(body.toSiteId) : null;

      try {
        const event = await app.db.$transaction((tx) =>
          applyStockMovementInTx(tx, {
            orgId,
            stockItemId: request.params.id,
            locationId: body.locationId,
            movement: body.type,
            qty: body.type === 'ADJUST' ? body.countedQty : body.qty,
            toPersonId,
            toSiteId,
            note: body.note,
            source: 'WEB',
            actorUserId: user.id,
            idempotencyKey: key,
          }),
        );
        const item = await loadStockItem(app.db, orgId, request.params.id);
        return { item: toStockItemView(item), eventId: event?.id ?? null, replayed: false };
      } catch (err) {
        if (key && err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          const existing = await app.db.custodyEvent.findUnique({ where: { idempotencyKey: key } });
          const item = await loadStockItem(app.db, orgId, request.params.id);
          if (existing)
            return { item: toStockItemView(item), eventId: existing.id, replayed: true };
        }
        throw err;
      }
    },
  );
};
