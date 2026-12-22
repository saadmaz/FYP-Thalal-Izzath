import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { Db } from '@fyp/db';
import { HealthResponse } from '@fyp/shared';
import Fastify, { type FastifyBaseLogger } from 'fastify';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import type { Config } from './config';
import { OutboxMailer, smtpMailer, type Mailer } from './lib/mailer';
import { adminRoutes } from './modules/admin/admin.routes';
import { alertRoutes } from './modules/alerts/alerts.routes';
import { assetRoutes } from './modules/assets/assets.routes';
import { auditRoutes } from './modules/audit/audit.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { passwordResetRoutes } from './modules/auth/password-reset.routes';
import { tapRoutes } from './modules/custody/taps.routes';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes';
import { kitRoutes } from './modules/kits/kits.routes';
import { maintenanceRoutes } from './modules/maintenance/maintenance.routes';
import { stockRoutes } from './modules/stock/stock.routes';
import { tagRoutes } from './modules/tags/tags.routes';
import { transferRoutes } from './modules/transfer/transfer.routes';
import { registerErrorHandler } from './plugins/errors';
import { registerSessionAuth } from './plugins/session';
import { RealtimeHub } from './realtime/hub';
import { realtimeRoutes } from './realtime/realtime.routes';
import './types';

export const API_VERSION = '0.6.0';

export interface ServerDeps {
  config: Config;
  db: Db;
  /** Shared with the Postgres listener that feeds it; created here if omitted. */
  realtime?: RealtimeHub;
  /** Where emails go; from SMTP_URL if omitted, else the API log. */
  mailer?: Mailer;
}

/**
 * SMTP when configured. Otherwise each message goes to the log: in full during development,
 * so a reset link can be copied from the terminal, but never in production, where a link in
 * the log would let anyone who reads it take over the account.
 */
function defaultMailer(log: FastifyBaseLogger, config: Config): Mailer {
  if (config.SMTP_URL) return smtpMailer(config.SMTP_URL, config.MAIL_FROM);
  return new OutboxMailer((m) =>
    config.NODE_ENV === 'production'
      ? log.warn({ to: m.to, subject: m.subject }, 'SMTP_URL is not set: email not sent')
      : log.info(`Email to ${m.to}: ${m.subject}\n${m.text}`),
  );
}

export async function buildServer({
  config,
  db,
  realtime = new RealtimeHub(),
  mailer,
}: ServerDeps) {
  const app = Fastify({ logger: { level: config.LOG_LEVEL } }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);

  app.decorate('db', db);
  app.decorate('config', config);
  app.decorate('realtime', realtime);
  app.decorate('mailer', mailer ?? defaultMailer(app.log, config));
  // Open SSE streams would otherwise keep close() waiting forever.
  app.addHook('preClose', async () => realtime.closeAll());
  registerSessionAuth(app);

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
    { config: { auth: 'public' }, schema: { tags: ['system'], response: { 200: HealthResponse } } },
    async () => ({
      status: 'ok' as const,
      service: 'api',
      version: API_VERSION,
      time: new Date().toISOString(),
    }),
  );

  await app.register(authRoutes);
  await app.register(passwordResetRoutes);
  await app.register(adminRoutes);
  await app.register(tapRoutes);
  await app.register(assetRoutes);
  await app.register(tagRoutes);
  await app.register(dashboardRoutes);
  await app.register(kitRoutes);
  await app.register(stockRoutes);
  await app.register(maintenanceRoutes);
  await app.register(alertRoutes);
  await app.register(auditRoutes);
  await app.register(transferRoutes);
  await app.register(realtimeRoutes);

  return app;
}

export type App = Awaited<ReturnType<typeof buildServer>>;
