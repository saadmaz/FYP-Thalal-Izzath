import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { currentUser } from '../plugins/session';

const HEARTBEAT_MS = 25_000;

/**
 * GET /v1/realtime — Server-Sent Events stream of RealtimeMessage for the organisation.
 * Event names match `message.type` (asset.changed, stock.changed, alert.changed).
 */
export const realtimeRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/v1/realtime',
    {
      schema: {
        tags: ['realtime'],
        summary: 'Live stream of changes (Server-Sent Events)',
        produces: ['text/event-stream'],
      },
    },
    async (request, reply) => {
      const orgId = currentUser(request).orgId;
      reply.hijack();
      const res = reply.raw;
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
        // Hijacked replies skip the CORS plugin's hooks, so set the headers here.
        'access-control-allow-origin': app.config.WEB_ORIGIN,
        'access-control-allow-credentials': 'true',
      });
      res.write('retry: 3000\n: connected\n\n');

      const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
      const end = () => {
        clearInterval(heartbeat);
        unsubscribe();
        res.end();
      };
      const unsubscribe = app.realtime.subscribe(
        orgId,
        (message) => res.write(`event: ${message.type}\ndata: ${JSON.stringify(message)}\n\n`),
        end,
      );
      request.raw.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
      });
    },
  );
};
