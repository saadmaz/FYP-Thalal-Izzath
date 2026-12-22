import type { Db } from '@fyp/db';
import { DEV_USER_PASSWORD } from '@fyp/db/seed';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/server';
import { TEST_DATABASE_URL, USER, createTestApp, signIn, type TestApp } from './helpers';

const NEW_PASSWORD = 'a-brand-new-passphrase';

describe.skipIf(!TEST_DATABASE_URL)('password reset by email', () => {
  let app: App;
  let db: Db;
  let outbox: TestApp['outbox'];

  beforeAll(async () => {
    ({ app, db, outbox } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  const request = (email: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/auth/password-reset/request',
      payload: { email },
      headers: { cookie: '' },
    });
  const confirm = (token: string, password = NEW_PASSWORD) =>
    app.inject({
      method: 'POST',
      url: '/v1/auth/password-reset/confirm',
      payload: { token, password },
      headers: { cookie: '' },
    });
  const tokenFrom = (text: string) => /#token=([\w-]+)/.exec(text)![1]!;

  it('answers the same for unknown and known emails, and mails only the known one', async () => {
    const unknown = await request('nobody@sttps.example');
    expect(unknown.statusCode).toBe(202);
    expect(outbox).toHaveLength(0);

    const known = await request(USER.staff.toUpperCase());
    expect(known.statusCode).toBe(202);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(USER.staff);
    expect(outbox[0]!.text).toContain('http://localhost:5173/reset-password#token=');
  });

  it('stores only a hash of the token', async () => {
    const token = tokenFrom(outbox.at(-1)!.text);
    const rows = await db.passwordResetToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).not.toContain(token);
    expect(rows[0]!.id).toMatch(/^[0-9a-f]{64}$/);
  });

  it('sets the new password once, signs the user out everywhere, and refuses reuse', async () => {
    const session = await signIn(app, USER.staff);
    const token = tokenFrom(outbox.at(-1)!.text);

    const short = await confirm(token, 'short');
    expect(short.statusCode).toBe(400);

    const ok = await confirm(token);
    expect(ok.statusCode).toBe(204);
    const me = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { cookie: session },
    });
    expect(me.statusCode).toBe(401);

    await expect(signIn(app, USER.staff)).rejects.toThrow();
    await expect(signIn(app, USER.staff, NEW_PASSWORD)).resolves.toContain('fyp_session=');

    const again = await confirm(token, 'yet-another-passphrase');
    expect(again.statusCode).toBe(400);
    expect(again.json().code).toBe('RESET_LINK_INVALID');
  });

  it('refuses an expired link and replaces an earlier one with a new one', async () => {
    await request(USER.lead);
    const first = tokenFrom(outbox.at(-1)!.text);
    await request(USER.lead);
    const second = tokenFrom(outbox.at(-1)!.text);
    expect((await confirm(first)).statusCode).toBe(400);

    await db.passwordResetToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await confirm(second)).statusCode).toBe(400);
    await expect(signIn(app, USER.lead, DEV_USER_PASSWORD)).resolves.toContain('fyp_session=');
  });

  it('sends nothing for a deactivated account', async () => {
    await db.user.update({ where: { email: USER.manager }, data: { active: false } });
    const before = outbox.length;
    expect((await request(USER.manager)).statusCode).toBe(202);
    expect(outbox).toHaveLength(before);
    await db.user.update({ where: { email: USER.manager }, data: { active: true } });
  });

  it('limits requests per email', async () => {
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await request(USER.owner)).statusCode);
    expect(codes).toEqual([202, 202, 202, 429]);
  });
});
