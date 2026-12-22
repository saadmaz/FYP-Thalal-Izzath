import {
  ApiError,
  MobileTapRequest,
  ScanRequest,
  ScanResponse,
  TapRequest,
  TapResponse,
} from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { authenticateReader } from '../../plugins/reader-auth';
import { handleScan } from './scans.service';
import { currentUser } from '../../plugins/session';
import { handleMobileTap, handleTap } from './taps.service';

export const tapRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/v1/taps',
    {
      config: { auth: 'reader' },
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

  app.post(
    '/v1/scans',
    {
      config: { auth: 'reader' },
      preHandler: authenticateReader,
      schema: {
        tags: ['custody'],
        summary: 'Record one raw scan from a reader that cannot tell cards from tags',
        description:
          'A staff card returns kind CARD: the agent keeps it as the session card. An asset tag is handled as a tap with sessionCardUid as the card.',
        security: [{ readerKey: [] }],
        body: ScanRequest,
        response: { 200: ScanResponse, 401: ApiError, 409: ApiError },
      },
    },
    async (request) =>
      handleScan(app.db, request.reader!, request.body, app.config.DEFAULT_DUE_HOURS),
  );

  app.post(
    '/v1/taps/mobile',
    {
      schema: {
        tags: ['custody'],
        summary: 'Record a tap from a signed-in phone (Web NFC); the user is the card holder',
        body: MobileTapRequest,
        response: { 200: TapResponse, 401: ApiError, 409: ApiError, 422: ApiError },
      },
    },
    async (request) =>
      handleMobileTap(app.db, currentUser(request), request.body, app.config.DEFAULT_DUE_HOURS),
  );
};
