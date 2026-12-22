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
import { alertRoutes } from './modules/alerts/alerts.routes';
import { assetRoutes } from './modules/assets/assets.routes';
import { auditRoutes } from './modules/audit/audit.routes';
import { tapRoutes } from './modules/custody/taps.routes';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes';
import { kitRoutes } from './modules/kits/kits.routes';
import { maintenanceRoutes } from './modules/maintenance/maintenance.routes';
import { stockRoutes } from './modules/stock/stock.routes';
import { HttpError, registerErrorHandler } from './plugins/errors';
import { RealtimeHub } from './realtime/hub';
import { realtimeRoutes } from './realtime/realtime.routes';
import './types';

export const API_VERSION = '0.6.0';

export interface ServerDeps {
  config: Config;
  db: Db;
  /** Shared with the Postgres listener that feeds it; created here if omitted. */
  realtime?: RealtimeHub;
}

export async function buildServer({ config, db, realtime = new RealtimeHub() }: ServerDeps) {
  const app = Fastify({ logger: { level: config.LOG_LEVEL } }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);

  app.decorate('db', db);
  app.decorate('config', config);
  app.decorate('realtime', realtime);
  // Open SSE streams would otherwise keep close() waiting forever.
  app.addHook('preClose', async () => realtime.closeAll());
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
  await app.register(dashboardRoutes);
  await app.register(kitRoutes);
  await app.register(stockRoutes);
  await app.register(maintenanceRoutes);
  await app.register(alertRoutes);
  await app.register(auditRoutes);
  await app.register(realtimeRoutes);

  return app;
}

export type App = Awaited<ReturnType<typeof buildServer>>;
