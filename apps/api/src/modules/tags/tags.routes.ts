import { AddTagRequest, ApiError, AssetDetail } from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError, notFound } from '../../plugins/errors';
import { requirePermission } from '../../plugins/session';
import type { Db } from '@fyp/db';
import { assetDetailInclude, toAssetDetail } from '../assets/assets.mapper';

async function loadAssetDetail(db: Db, orgId: string, id: string) {
  const asset = await db.asset.findFirst({ where: { id, orgId }, include: assetDetailInclude });
  if (!asset) throw notFound('Asset');
  return toAssetDetail(asset);
}

const errors = { 403: ApiError, 404: ApiError, 409: ApiError, 422: ApiError };

/**
 * Tag enrolment: stick an NFC tag on an asset and record its UID, or retire a lost or damaged
 * tag. A UID means one thing to a reader, so it can't be both a tag and a staff card.
 */
export const tagRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/v1/assets/:id/tags',
    {
      schema: {
        tags: ['assets'],
        summary: 'Attach an NFC tag to an asset',
        params: z.object({ id: z.uuid() }),
        body: AddTagRequest,
        response: { 201: AssetDetail, ...errors },
      },
    },
    async (request, reply) => {
      const { orgId } = requirePermission(request, 'tags.manage');
      const { uid } = request.body;
      const asset = await app.db.asset.findFirst({ where: { id: request.params.id, orgId } });
      if (!asset) throw notFound('Asset');
      const [tag, card] = await Promise.all([
        app.db.tag.findUnique({
          where: { orgId_uid: { orgId, uid } },
          include: { asset: { select: { equipmentCode: true } } },
        }),
        app.db.credential.count({ where: { orgId, uid } }),
      ]);
      if (card) throw new HttpError(409, 'UID_IN_USE', 'That UID is a staff card.');
      if (tag) {
        // A retired tag found again on the same asset can simply come back into use.
        if (tag.assetId === asset.id && !tag.active) {
          await app.db.tag.update({
            where: { id: tag.id },
            data: { active: true, retiredAt: null },
          });
        } else {
          throw new HttpError(
            409,
            'UID_IN_USE',
            `That tag is already registered to ${tag.asset.equipmentCode}${tag.active ? '' : ' (retired)'}.`,
          );
        }
      } else {
        await app.db.tag.create({ data: { orgId, assetId: asset.id, uid, kind: 'NFC' } });
      }
      return reply.code(201).send(await loadAssetDetail(app.db, orgId, asset.id));
    },
  );

  app.post(
    '/v1/tags/:id/retire',
    {
      schema: {
        tags: ['assets'],
        summary: 'Retire a lost or damaged tag (readers stop recognising it at once)',
        params: z.object({ id: z.uuid() }),
        response: { 200: AssetDetail, ...errors },
      },
    },
    async (request) => {
      const { orgId } = requirePermission(request, 'tags.manage');
      const tag = await app.db.tag.findFirst({ where: { id: request.params.id, orgId } });
      if (!tag) throw notFound('Tag');
      if (tag.active) {
        await app.db.tag.update({
          where: { id: tag.id },
          data: { active: false, retiredAt: new Date() },
        });
      }
      return loadAssetDetail(app.db, orgId, tag.assetId);
    },
  );
};
