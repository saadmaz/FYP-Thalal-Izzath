import { describe, expect, it } from 'vitest';
import { HealthResponse } from './health';

describe('HealthResponse', () => {
  it('accepts a well-formed payload', () => {
    const payload = {
      status: 'ok',
      service: 'api',
      version: '0.0.0',
      time: new Date().toISOString(),
    };
    expect(HealthResponse.parse(payload)).toEqual(payload);
  });

  it('rejects a non-ISO time', () => {
    const result = HealthResponse.safeParse({
      status: 'ok',
      service: 'api',
      version: '0.0.0',
      time: 'yesterday',
    });
    expect(result.success).toBe(false);
  });
});
