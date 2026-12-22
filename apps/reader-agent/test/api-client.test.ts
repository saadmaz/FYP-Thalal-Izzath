import { describe, expect, it } from 'vitest';
import { ApiError, HttpScanClient } from '../src/api-client';

const request = { uid: '04A00000000001', idempotencyKey: 'key-12345678' };
const ok = () =>
  new Response(JSON.stringify({ kind: 'UNKNOWN', message: 'nope' }), { status: 200 });

function client(responses: (() => Response | Promise<Response>)[]) {
  const bodies: string[] = [];
  const fetchImpl = (async (_url: URL, init: RequestInit) => {
    bodies.push(String(init.body));
    const next = responses.shift();
    if (!next) throw new Error('no more responses');
    return next();
  }) as unknown as typeof fetch;
  return { bodies, client: new HttpScanClient('http://api', 'rdr_key', fetchImpl, [0, 0]) };
}

describe('HttpScanClient', () => {
  it('retries network errors and 5xx with the same idempotency key', async () => {
    const { client: c, bodies } = client([
      () => Promise.reject(new TypeError('fetch failed')),
      () => new Response('{}', { status: 503 }),
      ok,
    ]);
    await expect(c.scan(request)).resolves.toMatchObject({ kind: 'UNKNOWN' });
    expect(bodies).toHaveLength(3);
    expect(new Set(bodies.map((b) => JSON.parse(b).idempotencyKey)).size).toBe(1);
  });

  it('does not retry a 4xx', async () => {
    const { client: c, bodies } = client([
      () =>
        new Response(JSON.stringify({ code: 'READER_AUTH_INVALID', message: 'bad key' }), {
          status: 401,
        }),
    ]);
    const err = await c.scan(request).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, code: 'READER_AUTH_INVALID' });
    expect(bodies).toHaveLength(1);
  });

  it('gives up after the last retry', async () => {
    const fail = () => Promise.reject(new TypeError('fetch failed'));
    const { client: c, bodies } = client([fail, fail, fail]);
    await expect(c.scan(request)).rejects.toThrow('fetch failed');
    expect(bodies).toHaveLength(3);
  });
});
