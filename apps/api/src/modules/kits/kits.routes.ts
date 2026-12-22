import {
  AddKitLineRequest,
  ApiError,
  CreateKitRequest,
  KitActionResponse,
  KitInRequest,
  KitOutRequest,
  KitView,
} from '@fyp/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError } from '../../plugins/errors';
import { notify } from '../custody/custody.service';
import { References } from '../references';
import {
  addKitLine,
  kitIn,
  kitInclude,
  kitOut,
  loadKit,
  removeKitLine,
  toKitView,
  type KitMoveResult,
} from './kits.service';
import {
  currentUser,
  requireInScope,
  requirePermission,
  type UserContext,
} from '../../plugins/session';

const IdParams = z.object({ id: z.uuid() });
const IdempotencyHeader = z.object({ 'idempotency-key': z.string().min(8).max(128).optional() });
const errors = { 404: ApiError, 409: ApiError, 422: ApiError };

const toResponse = (r: KitMoveResult) => ({
  kit: toKitView(r.kit),
  eventIds: r.eventIds,
  replayed: r.replayed,
});

export const kitRoutes: FastifyPluginAsyncZod = async (app) => {
  /** kits.manage, and for a LEAD only kits for their own business. */
  const authorizeKit = async (request: FastifyRequest, kitId: string): Promise<UserContext> => {
    const user = requirePermission(request, 'kits.manage');
    if (user.role === 'LEAD') {
      const kit = await loadKit(app.db, user.orgId, kitId);
      requireInScope(user, [kit.forBusinessId]);
    }
    return user;
  };

  app.get(
    '/v1/kits',
    {
      schema: {
        tags: ['kits'],
        summary: 'Kits (crates) with their lines',
        response: { 200: z.array(KitView) },
      },
    },
    async (request) => {
      const orgId = currentUser(request).orgId;
      const kits = await app.db.kit.findMany({
        where: { orgId },
        include: kitInclude,
        orderBy: { createdAt: 'asc' },
      });
      const now = new Date();
      return kits.map((k) => toKitView(k, now));
    },
  );

  app.get(
    '/v1/kits/:id',
    {
      schema: {
        tags: ['kits'],
        summary: 'One kit',
        params: IdParams,
        response: { 200: KitView, 404: ApiError },
      },
    },
    async (request) =>
      toKitView(await loadKit(app.db, currentUser(request).orgId, request.params.id)),
  );

  app.post(
    '/v1/kits',
    {
      schema: {
        tags: ['kits'],
        summary: 'Create an empty kit',
        body: CreateKitRequest,
        response: { 201: KitView, 422: ApiError },
      },
    },
    async (request, reply) => {
      const user = requirePermission(request, 'kits.manage');
      const body = request.body;
      requireInScope(user, [body.forBusinessId]);
      const orgId = user.orgId;
      const refs = new References(app.db, orgId);
      const kit = await app.db.$transaction(async (tx) => {
        const created = await tx.kit.create({
          data: {
            orgId,
            name: body.name,
            colour: body.colour ?? null,
            leadPersonId: body.leadPersonId ? (await refs.person(body.leadPersonId)).id : null,
            forBusinessId: body.forBusinessId ? await refs.business(body.forBusinessId) : null,
          },
        });
        await notify(tx, {
          type: 'kit.changed',
          orgId,
          kitId: created.id,
          at: new Date().toISOString(),
        });
        return loadKit(tx, orgId, created.id);
      });
      return reply.code(201).send(toKitView(kit));
    },
  );

  app.delete(
    '/v1/kits/:id',
    {
      schema: {
        tags: ['kits'],
        summary: 'Delete a kit that has never gone out',
        params: IdParams,
        response: { 204: z.null(), ...errors },
      },
    },
    async (request, reply) => {
      const { orgId } = await authorizeKit(request, request.params.id);
      const kit = await loadKit(app.db, orgId, request.params.id);
      const history = await app.db.custodyEvent.count({ where: { kitId: kit.id } });
      if (kit.state !== 'READY' || history > 0) {
        throw new HttpError(
          409,
          'KIT_HAS_HISTORY',
          'This kit has gone out before, so it is kept for the audit log. Empty it instead.',
        );
      }
      await app.db.$transaction(async (tx) => {
        await tx.kit.delete({ where: { id: kit.id } });
        await notify(tx, {
          type: 'kit.changed',
          orgId,
          kitId: kit.id,
          at: new Date().toISOString(),
        });
      });
      return reply.code(204).send(null);
    },
  );

  app.post(
    '/v1/kits/:id/lines',
    {
      schema: {
        tags: ['kits'],
        summary: 'Put an asset or a quantity of stock in a kit',
        params: IdParams,
        body: AddKitLineRequest,
        response: { 200: KitView, ...errors },
      },
    },
    async (request) => {
      const { orgId } = await authorizeKit(request, request.params.id);
      return toKitView(await addKitLine(app.db, orgId, request.params.id, request.body));
    },
  );

  app.delete(
    '/v1/kits/:id/lines/:lineId',
    {
      schema: {
        tags: ['kits'],
        summary: 'Take a line out of a kit',
        params: IdParams.extend({ lineId: z.uuid() }),
        response: { 200: KitView, ...errors },
      },
    },
    async (request) => {
      const { orgId } = await authorizeKit(request, request.params.id);
      return toKitView(
        await removeKitLine(app.db, orgId, request.params.id, request.params.lineId),
      );
    },
  );

  app.post(
    '/v1/kits/:id/out',
    {
      schema: {
        tags: ['kits'],
        summary: 'Send the whole kit out (all lines, one transaction)',
        params: IdParams,
        headers: IdempotencyHeader,
        body: KitOutRequest,
        response: { 200: KitActionResponse, ...errors },
      },
    },
    async (request) => {
      const user = await authorizeKit(request, request.params.id);
      if (request.body.forBusinessId) requireInScope(user, [request.body.forBusinessId]);
      return toResponse(
        await kitOut(app.db, user.orgId, request.params.id, request.body, {
          defaultDueHours: app.config.DEFAULT_DUE_HOURS,
          idempotencyKey: request.headers['idempotency-key'] ?? null,
          actorUserId: user.id,
        }),
      );
    },
  );

  app.post(
    '/v1/kits/:id/in',
    {
      schema: {
        tags: ['kits'],
        summary: 'Return the kit: everything that went out with it, plus unused stock',
        params: IdParams,
        headers: IdempotencyHeader,
        body: KitInRequest,
        response: { 200: KitActionResponse, ...errors },
      },
    },
    async (request) => {
      const user = await authorizeKit(request, request.params.id);
      return toResponse(
        await kitIn(app.db, user.orgId, request.params.id, request.body, {
          idempotencyKey: request.headers['idempotency-key'] ?? null,
          actorUserId: user.id,
        }),
      );
    },
  );
};
