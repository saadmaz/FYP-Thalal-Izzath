/**
 * RQ2 — tap → dashboard latency. How long from a reader tap until an open dashboard knows?
 *
 * For each tap it measures, on one clock (this process):
 *  - response: POST /v1/taps until the reader gets its answer (beep);
 *  - push: POST until the dashboard's SSE stream delivers the matching asset.changed;
 *  - screen: push plus the REST refetch the dashboard then makes (GET /v1/assets/:id).
 * One staff card taps one tag over and over, so the asset alternates checked out / checked in.
 *
 * Local (default): the real API in process on a freshly seeded scratch database, LISTEN/NOTIFY
 * included. Remote: against a running deployment, e.g. over LAN or 4G:
 *   pnpm --filter @fyp/evaluation rq2 --taps 200
 *   pnpm --filter @fyp/evaluation rq2 --api-url http://192.168.1.20:4000 --email owner@… \
 *     --password … --reader-key … --card 04C0… --tag 04A0… --label lan
 */
import { RealtimeHub } from '@fyp/api/realtime/hub';
import { PgListener } from '@fyp/api/realtime/pg-listener';
import { DEV_READER_KEY, DEV_USER_PASSWORD, cardUid, tagUid } from '@fyp/db/seed-data';
import { args, writeCsv, writeJson } from './lib/output';
import { createRng } from './lib/prng';
import { mean, percentile, round } from './lib/stats';
import { startSystem } from './lib/system';

const opts = args();
const TAPS = Number(opts.taps ?? 200);
const LABEL = opts.label ?? (opts['api-url'] ? 'remote' : 'localhost');
const rng = createRng(Number(opts.seed ?? 11));

let baseUrl: string;
let shutdown = async () => {};
let email = opts.email ?? 'owner@sttps.example';
let password = opts.password ?? DEV_USER_PASSWORD;
const readerKey = opts['reader-key'] ?? DEV_READER_KEY;
const card = opts.card ?? cardUid(3); // Nimal, Van 1 lead, in the seed
const tag = opts.tag ?? tagUid(3); // STTPSSEP001, in store in the seed

if (opts['api-url']) {
  baseUrl = opts['api-url'].replace(/\/$/, '');
} else {
  const realtime = new RealtimeHub();
  const sys = await startSystem({ realtime });
  const listener = new PgListener(sys.url, realtime, sys.app.log);
  await listener.start();
  baseUrl = await sys.app.listen({ host: '127.0.0.1', port: 0 });
  email = 'owner@sttps.example';
  password = DEV_USER_PASSWORD;
  shutdown = async () => {
    await listener.stop();
    await sys.close();
  };
}

// ─── Sign in and open the stream, as the dashboard does ───
const login = await fetch(`${baseUrl}/v1/auth/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) throw new Error(`sign-in failed: ${login.status} ${await login.text()}`);
const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0]!;

const waiting = new Map<string, (at: number) => void>();
const early = new Map<string, number>();
const stream = new AbortController();
const sse = await fetch(`${baseUrl}/v1/realtime`, { headers: { cookie }, signal: stream.signal });
if (!sse.ok || !sse.body) throw new Error(`stream failed: ${sse.status}`);
void (async () => {
  const reader = sse.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let end: number;
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const at = performance.now();
        const data = frame.split('\n').find((l) => l.startsWith('data:'));
        if (!data) continue;
        const msg = JSON.parse(data.slice(5)) as { type: string; eventId?: string };
        if (msg.type !== 'asset.changed' || !msg.eventId) continue;
        const resolve = waiting.get(msg.eventId);
        if (resolve) resolve(at);
        else early.set(msg.eventId, at); // pushed before the HTTP response arrived
      }
    }
  } catch {
    // Aborted at the end of the run.
  }
})();

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
await pause(300);

// ─── Taps ───
interface Sample {
  n: number;
  outcome: string;
  responseMs: number;
  pushMs: number;
  screenMs: number;
}
const samples: Sample[] = [];
let timeouts = 0;

for (let n = 1; n <= TAPS; n++) {
  const t0 = performance.now();
  const res = await fetch(`${baseUrl}/v1/taps`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${readerKey}` },
    body: JSON.stringify({ cardUid: card, tagUid: tag, idempotencyKey: crypto.randomUUID() }),
  });
  const t1 = performance.now();
  const body = (await res.json()) as { outcome: string; eventId?: string; assetId?: string };
  if (!body.eventId || !body.assetId)
    throw new Error(`tap ${n} recorded nothing: ${JSON.stringify(body)}`);
  const pushedAt =
    early.get(body.eventId) ??
    (await Promise.race([
      new Promise<number>((resolve) => waiting.set(body.eventId!, resolve)),
      pause(10_000).then(() => Number.NaN),
    ]));
  waiting.delete(body.eventId);
  if (Number.isNaN(pushedAt)) {
    timeouts++;
    continue;
  }
  await fetch(`${baseUrl}/v1/assets/${body.assetId}`, { headers: { cookie } }).then((r) =>
    r.json(),
  );
  const t3 = performance.now();
  samples.push({
    n,
    outcome: body.outcome,
    responseMs: t1 - t0,
    pushMs: pushedAt - t0,
    screenMs: t3 - t0,
  });
  await pause(rng.int(100, 400)); // people don't tap back to back
}

stream.abort();
await shutdown();

// ─── Results ───
const stat = (xs: number[]) => ({
  n: xs.length,
  meanMs: round(mean(xs)),
  p50Ms: round(percentile(xs, 50)),
  p95Ms: round(percentile(xs, 95)),
  maxMs: round(Math.max(...xs)),
});
const summary = {
  study: 'RQ2 tap → dashboard latency',
  network: LABEL,
  data: opts['api-url']
    ? 'Real API over the network named above, scripted taps of one card and tag.'
    : 'API, database and client on one machine (localhost); network delay excluded. LAN and 4G runs use --api-url.',
  taps: TAPS,
  timeouts,
  response: stat(samples.map((s) => s.responseMs)),
  push: stat(samples.map((s) => s.pushMs)),
  screen: stat(samples.map((s) => s.screenMs)),
  target: 'p95 of screen < 2000 ms',
  meetsTarget:
    percentile(
      samples.map((s) => s.screenMs),
      95,
    ) < 2000 && timeouts === 0,
};
writeCsv(
  `rq2-latency-${LABEL}.csv`,
  ['tap', 'outcome', 'response_ms', 'push_ms', 'screen_ms'],
  samples.map((s) => [
    s.n,
    s.outcome,
    round(s.responseMs, 2),
    round(s.pushMs, 2),
    round(s.screenMs, 2),
  ]),
);
writeJson(`rq2-latency-${LABEL}.json`, summary);
console.log(
  `RQ2 (${LABEL}): ${samples.length} taps, push p50 ${summary.push.p50Ms} ms / p95 ${summary.push.p95Ms} ms, ` +
    `screen p95 ${summary.screen.p95Ms} ms, timeouts ${timeouts}`,
);
if (!summary.meetsTarget) process.exitCode = 1;
