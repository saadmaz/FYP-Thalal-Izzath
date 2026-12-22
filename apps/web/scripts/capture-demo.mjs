// Records what a running local API returns for every page, so the demo build can show the
// seeded sample data with no API or database behind it.
//
//   SEED_USER_PASSWORD=... node apps/web/scripts/capture-demo.mjs
//
// Needs `pnpm dev` (API on :4000) and a seeded database. Writes src/demo/snapshot.json.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const api = process.env.DEMO_API_URL ?? 'http://127.0.0.1:4000';
const email = process.env.DEMO_EMAIL ?? 'owner@sttps.example';
const password = process.env.SEED_USER_PASSWORD;
if (!password) throw new Error('Set SEED_USER_PASSWORD to the seeded logins’ password');

const login = await fetch(`${api}/v1/auth/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) throw new Error(`Sign-in failed: ${login.status} ${await login.text()}`);
const cookie = login.headers
  .getSetCookie()
  .map((c) => c.split(';')[0])
  .join('; ');

const snapshot = {};
async function grab(path) {
  const res = await fetch(`${api}${path}`, { headers: { cookie, accept: 'application/json' } });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const body = await res.json();
  snapshot[path] = body;
  return body;
}

await grab('/v1/auth/me');
await grab('/v1/health');
const reference = await grab('/v1/reference');
await grab('/v1/dashboard/summary');
for (const site of reference.sites) await grab(`/v1/sites/${site.id}/rack`);
const assets = await grab('/v1/assets');
for (const asset of assets) {
  await grab(`/v1/assets/${asset.id}`);
  await grab(`/v1/assets/${asset.id}/history?limit=100`);
}
const audit = await grab('/v1/events?limit=50');
snapshot['/v1/events?limit=50'] = { ...audit, nextBefore: null };
await grab('/v1/kits');
await grab('/v1/stock-items');
for (const status of ['active', 'OPEN', 'ACKNOWLEDGED', 'RESOLVED'])
  await grab(`/v1/alerts?status=${status}`);
await grab('/v1/maintenance/due');
const users = await grab('/v1/admin/users');
// Leave out logins switched off during local testing.
snapshot['/v1/admin/users'] = users.filter((u) => u.active);
await grab('/v1/admin/people');
await grab('/v1/admin/readers');

const out = fileURLToPath(new URL('../src/demo/snapshot.json', import.meta.url));
writeFileSync(out, `${JSON.stringify(snapshot)}\n`);
console.log(`Wrote ${Object.keys(snapshot).length} responses to ${out}`);
