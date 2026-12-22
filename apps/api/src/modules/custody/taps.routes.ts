import { ApiError, TapRequest, TapResponse } from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { authenticateReader } from '../../plugins/reader-auth';
import { handleTap } from './taps.service';

export const tapRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/v1/taps',
    {
      preHandler: authenticateReader,
      schema: {
        tags: ['custody'],
        summary: 'Record a card-then-tag tap from a reader',
        security: [{ readerKey: [] }],
        body: TapRequest,
        response: { 200: TapResponse, 401: ApiError, 409: ApiError },
      },
    },
    async (request) =>
      handleTap(app.db, request.reader!, request.body, app.config.DEFAULT_DUE_HOURS),
  );
};
