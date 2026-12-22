import type { ScanRequest, ScanResponse } from '@fyp/shared';
import { describe, expect, it } from 'vitest';
import type { ScanClient } from '../src/api-client';
import { ReaderSession } from '../src/session';

class FakeClient implements ScanClient {
  readonly requests: ScanRequest[] = [];
  constructor(private readonly reply: (r: ScanRequest) => ScanResponse) {}
  async scan(request: ScanRequest) {
    this.requests.push(request);
    return this.reply(request);
  }
}

const CARD = '04C00000000001';
const TAG = '04A00000000001';
const reply = (r: ScanRequest): ScanResponse =>
  r.uid.startsWith('04C0')
    ? { kind: 'CARD', personName: 'Test Person', message: 'hi' }
    : {
        kind: 'TAG',
        outcome: r.sessionCardUid ? 'CHECKED_OUT' : 'INFO',
        message: '',
        replayed: false,
      };

function setup() {
  let now = 1_000_000;
  let n = 0;
  const client = new FakeClient(reply);
  const session = new ReaderSession(
    client,
    30_000,
    () => now,
    () => `key-${++n}`,
  );
  return { client, session, advance: (ms: number) => (now += ms) };
}

describe('ReaderSession', () => {
  it('sends a tag with no card as info only', async () => {
    const { client, session } = setup();
    await session.scan(TAG);
    expect(client.requests[0]?.sessionCardUid).toBeUndefined();
  });

  it('opens a session on a card and sends it with the next tag', async () => {
    const { client, session } = setup();
    await session.scan(CARD.toLowerCase());
    expect(session.current?.personName).toBe('Test Person');
    const res = await session.scan(TAG);
    expect(res).toMatchObject({ kind: 'TAG', outcome: 'CHECKED_OUT' });
    expect(client.requests[1]?.sessionCardUid).toBe(CARD);
  });

  it('expires the session after the timeout and extends it on each tag', async () => {
    const { client, session, advance } = setup();
    await session.scan(CARD);
    advance(20_000);
    await session.scan(TAG); // extends to +30 s from here
    advance(20_000);
    expect(session.current).not.toBeNull();
    advance(10_001);
    expect(session.current).toBeNull();
    await session.scan(TAG);
    expect(client.requests.at(-1)?.sessionCardUid).toBeUndefined();
  });

  it('uses a new idempotency key per scan and ends on demand', async () => {
    const { client, session } = setup();
    await session.scan(CARD);
    session.end();
    await session.scan(TAG);
    expect(client.requests.map((r) => r.idempotencyKey)).toEqual(['key-1', 'key-2']);
    expect(client.requests[1]?.sessionCardUid).toBeUndefined();
  });
});
