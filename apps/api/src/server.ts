import cors from '@fastify/cors';
import Fastify from 'fastify';
import type { HealthResponse } from '@fyp/shared';
import type { Config } from './config';

export const API_VERSION = '0.0.0';

export async function buildServer(config: Config) {
  const app = Fastify({ logger: { level: config.LOG_LEVEL } });

  await app.register(cors, { origin: config.WEB_ORIGIN, credentials: true });

  app.get('/v1/health', async (): Promise<HealthResponse> => ({
    status: 'ok',
    service: 'api',
    version: API_VERSION,
    time: new Date().toISOString(),
  }));

  return app;
}
