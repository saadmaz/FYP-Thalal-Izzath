import type { z } from 'zod';

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

/** Fired when the session has expired or was ended elsewhere; the app sends the user to sign in. */
export const UNAUTHORIZED_EVENT = 'fyp:unauthorized';

/** True in the static demo build, which runs on recorded sample data with no API. */
export const IS_DEMO = import.meta.env.MODE === 'demo';

async function send(path: string, init: RequestInit): Promise<Response> {
  if (IS_DEMO) return (await import('../demo/api')).demoFetch(path, init);
  return fetch(path, init);
}

async function request<T>(schema: z.ZodType<T>, path: string, init?: RequestInit): Promise<T> {
  const res = await send(path, {
    ...init,
    headers: { accept: 'application/json', ...init?.headers },
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (body ?? {}) as { code?: string; message?: string };
    if (err.code === 'AUTH_REQUIRED') window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiRequestError(res.status, err.code, err.message ?? `API responded ${res.status}`);
  }
  return schema.parse(body);
}

export function apiGet<T>(schema: z.ZodType<T>, path: string, signal?: AbortSignal): Promise<T> {
  return request(schema, path, { signal });
}

export function apiPost<T>(
  schema: z.ZodType<T>,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  return request(schema, path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

export function apiPatch<T>(schema: z.ZodType<T>, path: string, body: unknown): Promise<T> {
  return request(schema, path, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function apiDelete<T>(schema: z.ZodType<T>, path: string): Promise<T> {
  return request(schema, path, { method: 'DELETE' });
}

/** Builds a query string from defined, non-empty values. */
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}
