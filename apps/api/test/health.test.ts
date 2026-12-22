import { createPrismaClient } from '@fyp/db';
import { HealthResponse } from '@fyp/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { buildServer, type App } from '../src/server';

describe('GET /v1/health', () => {
  let app: App;

  beforeAll(async () => {
    // The client connects lazily, so the health check needs no database.
    const db = createPrismaClient('postgresql://unused@localhost:1/none');
    app = await buildServer({ config: loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }), db });
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns a valid health payload', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json()).service).toBe('api');
  });

  it('serves the OpenAPI document', async () => {
    const res = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(res.statusCode).toBe(200);
    expect(Object.keys(res.json().paths)).toContain('/v1/taps');
  });
});

describe('loadConfig', () => {
  it('rejects a non-numeric port', () => {
    expect(() => loadConfig({ API_PORT: 'abc' })).toThrow(/Invalid API configuration/);
  });
});
