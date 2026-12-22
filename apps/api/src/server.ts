import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { Db } from '@fyp/db';
import { HealthResponse } from '@fyp/shared';
import Fastify from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Config } from './config';
import { assetRoutes } from './modules/assets/assets.routes';
import { tapRoutes } from './modules/custody/taps.routes';
import { HttpError, registerErrorHandler } from './plugins/errors';
import './types';

export const API_VERSION = '0.2.0';

export interface ServerDeps {
  config: Config;
  db: Db;
}

export async function buildServer({ config, db }: ServerDeps) {
  const app = Fastify({ logger: { level: config.LOG_LEVEL } }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);

  app.decorate('db', db);
  app.decorate('config', config);
  let orgId: Promise<string> | undefined;
  app.decorate('resolveOrgId', () => {
    orgId ??= db.organisation
      .findUnique({ where: { slug: config.ORG_SLUG }, select: { id: true } })
      .then((org) => {
        if (org) return org.id;
        orgId = undefined; // retry next time, e.g. after seeding
        throw new HttpError(
          503,
          'ORG_NOT_FOUND',
          `Organisation "${config.ORG_SLUG}" not found. Run pnpm db:seed.`,
        );
      });
    return orgId;
  });

  await app.register(cors, { origin: config.WEB_ORIGIN, credentials: true });
  await app.register(swagger, {
    openapi: {
      info: { title: 'Equipment Tracker API', version: API_VERSION },
      components: {
        securitySchemes: { readerKey: { type: 'http', scheme: 'bearer' } },
      },
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  app.get(
    '/v1/health',
    { schema: { tags: ['system'], response: { 200: HealthResponse } } },
    async () => ({
      status: 'ok' as const,
      service: 'api',
      version: API_VERSION,
      time: new Date().toISOString(),
    }),
  );

  await app.register(tapRoutes);
  await app.register(assetRoutes);

  return app;
}

export type App = Awaited<ReturnType<typeof buildServer>>;
