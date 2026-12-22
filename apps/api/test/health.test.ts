import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HealthResponse } from '@fyp/shared';
import { loadConfig } from '../src/config';
import { buildServer } from '../src/server';

describe('GET /v1/health', () => {
  let app: Awaited<ReturnType<typeof buildServer>>;

  beforeAll(async () => {
    app = await buildServer(loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }));
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns a valid health payload', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json()).service).toBe('api');
  });
});

describe('loadConfig', () => {
  it('rejects a non-numeric port', () => {
    expect(() => loadConfig({ API_PORT: 'abc' })).toThrow(/Invalid API configuration/);
  });
});
