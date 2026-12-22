// Stand-in for the API in the demo build (`pnpm --filter @fyp/web build:demo`): answers reads from a recorded copy
// of the seeded sample data and refuses every change. See scripts/capture-demo.mjs.
import snapshot from './snapshot.json';

const data = snapshot as Record<string, unknown>;
const SIGNED_OUT = 'fyp-demo-signed-out';

export const DEMO_READ_ONLY =
  'This is a demo with sample data, so changes are not saved. Run the app locally to try it.';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function error(status: number, code: string, message: string): Response {
  return json(status, { code, message });
}

type Row = Record<string, unknown>;
const idOf = (value: unknown) => (value as { id?: string } | null)?.id;

function filterAssets(params: URLSearchParams): unknown {
  const rows = data['/v1/assets'] as Row[];
  const q = params.get('q')?.toLowerCase();
  return rows.filter(
    (a) =>
      (!params.get('status') || a.status === params.get('status')) &&
      (!params.get('siteId') || idOf(a.site) === params.get('siteId')) &&
      (!params.get('ownerBusinessId') || idOf(a.owner) === params.get('ownerBusinessId')) &&
      (!params.get('usingBusinessId') || idOf(a.usingBusiness) === params.get('usingBusinessId')) &&
      (!params.get('holderPersonId') || idOf(a.holder) === params.get('holderPersonId')) &&
      (params.get('overdue') !== 'true' || a.overdue === true) &&
      (!q || `${String(a.name)} ${String(a.equipmentCode)}`.toLowerCase().includes(q)),
  );
}

function filterAudit(params: URLSearchParams): unknown {
  if (params.get('before')) return { events: [], nextBefore: null };
  const page = data['/v1/events?limit=50'] as { events: Row[] };
  const from = params.get('from');
  const to = params.get('to');
  return {
    events: page.events.filter(
      (e) =>
        (!params.get('type') || e.type === params.get('type')) &&
        (!from || String(e.occurredAt) >= from) &&
        (!to || String(e.occurredAt) < to),
    ),
    nextBefore: null,
  };
}

function read(url: URL): Response {
  if (url.pathname === '/v1/auth/me' && sessionStorage.getItem(SIGNED_OUT)) {
    return error(401, 'AUTH_REQUIRED', 'Sign in to continue');
  }
  if (url.pathname === '/v1/assets') return json(200, filterAssets(url.searchParams));
  if (url.pathname === '/v1/events') return json(200, filterAudit(url.searchParams));
  if (url.pathname === '/v1/events/export') {
    return error(403, 'DEMO_READ_ONLY', DEMO_READ_ONLY);
  }
  const body = data[url.pathname + url.search] ?? data[url.pathname];
  return body === undefined ? error(404, 'NOT_FOUND', 'Not in the demo data') : json(200, body);
}

/** Answers one API request from the recorded data. */
export function demoFetch(path: string, init?: RequestInit): Promise<Response> {
  const url = new URL(path, window.location.origin);
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method === 'GET') return Promise.resolve(read(url));

  // Signing in and out works with any email and password, so every page can be seen.
  if (url.pathname === '/v1/auth/login') {
    sessionStorage.removeItem(SIGNED_OUT);
    return Promise.resolve(json(200, data['/v1/auth/me']));
  }
  if (url.pathname === '/v1/auth/logout') {
    sessionStorage.setItem(SIGNED_OUT, '1');
    return Promise.resolve(json(200, null));
  }
  return Promise.resolve(error(403, 'DEMO_READ_ONLY', DEMO_READ_ONLY));
}
