import type { Db, Prisma } from '@fyp/db';
import {
  ApiError,
  AssetActionRequest,
  AssetActionResponse,
  AssetDetail,
  AssetListQuery,
  AssetSummary,
  CustodyEventView,
  HistoryQuery,
  type AssetCommand,
  type Destination,
} from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError, notFound } from '../../plugins/errors';
import { executeAssetCommand } from '../custody/custody.service';
import {
  assetDetailInclude,
  assetSummaryInclude,
  eventViewInclude,
  toAssetDetail,
  toAssetSummary,
  toEventView,
} from './assets.mapper';

const HOUR = 3_600_000;
const IdParams = z.object({ id: z.uuid() });

export const assetRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/v1/assets',
    {
      schema: {
        tags: ['assets'],
        summary: 'List assets with their current custody state',
        querystring: AssetListQuery,
        response: { 200: z.array(AssetSummary) },
      },
    },
    async (request) => {
      const orgId = await app.resolveOrgId();
      const q = request.query;
      const now = new Date();
      const state: Prisma.AssetStateWhereInput = {
        ...(q.status && { status: q.status }),
        ...(q.usingBusinessId && { usingBusinessId: q.usingBusinessId }),
        ...(q.siteId && { siteId: q.siteId }),
        ...(q.holderPersonId && { holderPersonId: q.holderPersonId }),
        ...(q.overdue === true && { status: 'IN_USE', dueBackAt: { lt: now } }),
      };
      const assets = await app.db.asset.findMany({
        where: {
          orgId,
          ...(q.ownerBusinessId && { ownerBusinessId: q.ownerBusinessId }),
          ...(Object.keys(state).length > 0 && { state }),
          ...(q.q && {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { equipmentCode: { contains: q.q, mode: 'insensitive' } },
              { tags: { some: { uid: { contains: q.q.toUpperCase() } } } },
            ],
          }),
        },
        include: assetSummaryInclude,
        orderBy: { equipmentCode: 'asc' },
      });
      return assets.map((a) => toAssetSummary(a, now));
    },
  );

  app.get(
    '/v1/assets/:id',
    {
      schema: {
        tags: ['assets'],
        summary: 'Get one asset, including the actions it allows now',
        params: IdParams,
        response: { 200: AssetDetail, 404: ApiError },
      },
    },
    async (request) =>
      toAssetDetail(await loadAsset(app.db, await app.resolveOrgId(), request.params.id)),
  );

  app.get(
    '/v1/assets/:id/history',
    {
      schema: {
        tags: ['assets'],
        summary: 'Custody history of an asset, newest first',
        params: IdParams,
        querystring: HistoryQuery,
        response: { 200: z.array(CustodyEventView), 404: ApiError },
      },
    },
    async (request) => {
      const orgId = await app.resolveOrgId();
      await loadAsset(app.db, orgId, request.params.id);
      const { limit, before } = request.query;
      const events = await app.db.custodyEvent.findMany({
        where: { orgId, assetId: request.params.id },
        include: eventViewInclude,
        // uuid v7 ids sort by creation time, so they make a stable tie-breaker and cursor.
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
        take: limit,
        ...(before && { cursor: { id: before }, skip: 1 }),
      });
      return events.map(toEventView);
    },
  );

  app.post(
    '/v1/assets/:id/actions',
    {
      schema: {
        tags: ['custody'],
        summary: 'Apply a custody action from the web (same rules as a tap)',
        params: IdParams,
        headers: z.object({ 'idempotency-key': z.string().min(8).max(128).optional() }),
        body: AssetActionRequest,
        response: {
          200: AssetActionResponse,
          400: ApiError,
          404: ApiError,
          409: ApiError,
          422: ApiError,
        },
      },
    },
    async (request) => {
      const orgId = await app.resolveOrgId();
      const asset = await loadAsset(app.db, orgId, request.params.id);
      const command = await buildCommand(
        app.db,
        orgId,
        asset,
        request.body,
        app.config.DEFAULT_DUE_HOURS,
      );
      const { event, replayed } = await executeAssetCommand(app.db, {
        orgId,
        assetId: asset.id,
        command,
        source: 'WEB',
        note: request.body.note ?? null,
        idempotencyKey: request.headers['idempotency-key'] ?? null,
      });
      const updated = await loadAsset(app.db, orgId, asset.id);
      return { asset: toAssetDetail(updated), eventId: event.id, replayed };
    },
  );
};

async function loadAsset(db: Db, orgId: string, id: string) {
  const asset = await db.asset.findFirst({ where: { id, orgId }, include: assetDetailInclude });
  if (!asset) throw notFound('Asset');
  return asset;
}

type LoadedAsset = Awaited<ReturnType<typeof loadAsset>>;

/** Turns a web request into a state-machine command, filling defaults and checking references. */
async function buildCommand(
  db: Db,
  orgId: string,
  asset: LoadedAsset,
  body: AssetActionRequest,
  defaultDueHours: number,
): Promise<AssetCommand> {
  const refs = new References(db, orgId);

  switch (body.action) {
    case 'CHECK_OUT': {
      const person = await refs.person(body.toPersonId);
      return {
        action: 'CHECK_OUT',
        toPersonId: person.id,
        forBusinessId: body.forBusinessId
          ? await refs.business(body.forBusinessId)
          : (person.homeBusinessId ?? asset.ownerBusinessId),
        toSiteId: body.toSiteId ? await refs.site(body.toSiteId) : undefined,
        dueBackAt: body.dueBackAt
          ? new Date(body.dueBackAt)
          : new Date(Date.now() + defaultDueHours * HOUR),
      };
    }
    case 'LEND':
      return {
        action: 'LEND',
        toPersonId: (await refs.person(body.toPersonId)).id,
        forBusinessId: await refs.business(body.forBusinessId),
        toSiteId: body.toSiteId ? await refs.site(body.toSiteId) : undefined,
        dueBackAt: new Date(body.dueBackAt),
      };
    case 'TRANSFER': {
      const person = await refs.person(body.toPersonId);
      return {
        action: 'TRANSFER',
        toPersonId: person.id,
        forBusinessId: body.forBusinessId ? await refs.business(body.forBusinessId) : undefined,
        toSiteId: body.toSiteId ? await refs.site(body.toSiteId) : undefined,
      };
    }
    case 'CHECK_IN':
    case 'RETURN_LEND':
    case 'MOVE_LOCATION':
    case 'REPAIRED':
      return { action: body.action, to: await refs.destination(body.to, asset) };
    case 'SENT_FOR_REPAIR':
      return {
        action: 'SENT_FOR_REPAIR',
        to: body.to ? await refs.destination(body.to, asset) : null,
      };
    case 'FAULT_REPORTED':
    case 'RETIRED':
      return { action: body.action };
  }
}

/** Checks that ids in a request belong to the organisation. */
class References {
  constructor(
    private readonly db: Db,
    private readonly orgId: string,
  ) {}

  async person(id: string) {
    const person = await this.db.person.findFirst({
      where: { id, orgId: this.orgId, active: true },
    });
    if (!person)
      throw new HttpError(422, 'UNKNOWN_PERSON', 'That person does not exist or is inactive.');
    return person;
  }

  async business(id: string) {
    const found = await this.db.business.count({ where: { id, orgId: this.orgId } });
    if (!found) throw new HttpError(422, 'UNKNOWN_BUSINESS', 'That business does not exist.');
    return id;
  }

  async site(id: string) {
    const found = await this.db.site.count({ where: { id, orgId: this.orgId } });
    if (!found) throw new HttpError(422, 'UNKNOWN_SITE', 'That site does not exist.');
    return id;
  }

  /** An explicit destination, or else the asset's home bay. */
  async destination(to: Destination | undefined, asset: LoadedAsset): Promise<Destination> {
    if (to) {
      await this.site(to.siteId);
      if (to.locationId) {
        const found = await this.db.storageLocation.count({
          where: { id: to.locationId, siteId: to.siteId },
        });
        if (!found) {
          throw new HttpError(422, 'UNKNOWN_LOCATION', 'That location is not at the given site.');
        }
      }
      return to;
    }
    if (!asset.homeLocation) {
      throw new HttpError(
        422,
        'DESTINATION_REQUIRED',
        'This asset has no home bay; say where it goes.',
      );
    }
    const home = await this.db.storageLocation.findUniqueOrThrow({
      where: { id: asset.homeLocation.id },
      select: { id: true, siteId: true },
    });
    return { siteId: home.siteId, locationId: home.id };
  }
}
