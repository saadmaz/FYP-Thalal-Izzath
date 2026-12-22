import type { Db } from '@fyp/db';
import { DEV_USER_PASSWORD } from '@fyp/db/seed';
import type { MfaChallenge } from '@fyp/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { totpAt } from '../src/lib/totp';
import type { App } from '../src/server';
import { TEST_DATABASE_URL, USER, createTestApp, signIn } from './helpers';

describe.skipIf(!TEST_DATABASE_URL)('two-factor sign-in', () => {
  let app: App;
  let db: Db;
  let managerCookie: string;
  let secret: string;
  let recoveryCodes: string[];

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
    managerCookie = await signIn(app, USER.manager);
  });

  afterAll(async () => {
    await app.close();
  });

  const asManager = (method: 'GET' | 'POST', url: string, payload?: object) =>
    app.inject({ method, url, headers: { cookie: managerCookie }, ...(payload && { payload }) });
  const passwordStep = (email: string = USER.manager, password = DEV_USER_PASSWORD) =>
    app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email, password },
      headers: { cookie: '' },
    });
  const codeStep = (challenge: string, code: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/auth/login/totp',
      payload: { challenge, code },
      headers: { cookie: '' },
    });
  /** A code for a step not yet used: the next window's, which the server accepts as drift. */
  const freshCode = (offsetSteps = 1) => totpAt(secret, Date.now() + offsetSteps * 30_000);

  it('sets up with a secret and QR link, and stores the secret encrypted', async () => {
    const res = await asManager('POST', '/v1/auth/totp/setup');
    expect(res.statusCode).toBe(200);
    ({ secret } = res.json());
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(res.json().otpauthUrl).toContain(`secret=${secret}`);
    const row = await db.user.findUniqueOrThrow({ where: { email: USER.manager } });
    expect(row.totpSecret).toMatch(/^v1\./);
    expect(row.totpSecret).not.toContain(secret);
    expect(row.totpEnabled).toBe(false);
    // Not enforced yet: the password alone still signs in.
    expect((await passwordStep()).json().email).toBe(USER.manager);
  });

  it('turns on only with a right code, and returns ten recovery codes', async () => {
    const wrong = await asManager('POST', '/v1/auth/totp/enable', { code: '000000' });
    expect(wrong.statusCode).toBe(400);
    const ok = await asManager('POST', '/v1/auth/totp/enable', {
      code: totpAt(secret, Date.now()),
    });
    expect(ok.statusCode).toBe(200);
    ({ recoveryCodes } = ok.json());
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    const me = await asManager('GET', '/v1/auth/me');
    expect(me.json().totpEnabled).toBe(true);
    const stored = await db.recoveryCode.findMany();
    expect(stored.map((r) => r.codeHash)).not.toContain(recoveryCodes[0]);
  });

  it('asks for a code after the password, without a session yet', async () => {
    const res = await passwordStep();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ mfaRequired: true });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('signs in with a code, and refuses the same code twice', async () => {
    const code = freshCode();
    const first = (await passwordStep()).json() as MfaChallenge;
    const ok = await codeStep(first.challenge, code);
    expect(ok.statusCode).toBe(200);
    expect(String(ok.headers['set-cookie'])).toContain('fyp_session=');
    expect(ok.json().email).toBe(USER.manager);
    expect((await codeStep(first.challenge, code)).json().code).toBe('CHALLENGE_EXPIRED');

    const second = (await passwordStep()).json() as MfaChallenge;
    const replay = await codeStep(second.challenge, code);
    expect(replay.statusCode).toBe(401);
    expect(replay.json().code).toBe('BAD_CODE');
  });

  it('accepts each recovery code once, typed loosely', async () => {
    const code = recoveryCodes[0]!;
    const a = (await passwordStep()).json() as MfaChallenge;
    expect(
      (await codeStep(a.challenge, ` ${code.toUpperCase().replace('-', ' ')} `)).statusCode,
    ).toBe(200);
    const b = (await passwordStep()).json() as MfaChallenge;
    expect((await codeStep(b.challenge, code)).statusCode).toBe(401);
  });

  it('ends a challenge after five wrong codes (another user: failures also count per email)', async () => {
    const lead = await signIn(app, USER.lead);
    const setup = await app.inject({
      method: 'POST',
      url: '/v1/auth/totp/setup',
      headers: { cookie: lead },
    });
    const leadSecret = setup.json().secret as string;
    await app.inject({
      method: 'POST',
      url: '/v1/auth/totp/enable',
      headers: { cookie: lead },
      payload: { code: totpAt(leadSecret, Date.now()) },
    });
    const { challenge } = (await passwordStep(USER.lead)).json() as MfaChallenge;
    for (let i = 0; i < 5; i++) {
      expect((await codeStep(challenge, '000000')).json().code).toBe('BAD_CODE');
    }
    const late = await codeStep(challenge, totpAt(leadSecret, Date.now() + 30_000));
    expect(late.json().code).toBe('CHALLENGE_EXPIRED');
    // And the email is now limited, even with the right password.
    expect((await passwordStep(USER.lead)).statusCode).toBe(429);
  });

  it('shows the status to admins and lets them reset it, signing the user out', async () => {
    const users = await app.inject({ method: 'GET', url: '/v1/admin/users' });
    const manager = users.json().find((u: { email: string }) => u.email === USER.manager);
    expect(manager.totpEnabled).toBe(true);

    const staff = await signIn(app, USER.staff);
    const refused = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${manager.id}/totp/reset`,
      headers: { cookie: staff },
    });
    expect(refused.statusCode).toBe(403);

    const reset = await app.inject({
      method: 'POST',
      url: `/v1/admin/users/${manager.id}/totp/reset`,
    });
    expect(reset.statusCode).toBe(204);
    expect((await asManager('GET', '/v1/auth/me')).statusCode).toBe(401);
    expect(await db.recoveryCode.count({ where: { userId: manager.id } })).toBe(0);
    managerCookie = await signIn(app, USER.manager);
  });

  it('turns off only with the password', async () => {
    const setup = await asManager('POST', '/v1/auth/totp/setup');
    secret = setup.json().secret;
    await asManager('POST', '/v1/auth/totp/enable', { code: totpAt(secret, Date.now()) });
    const wrong = await asManager('POST', '/v1/auth/totp/disable', { password: 'not-it' });
    expect(wrong.statusCode).toBe(401);
    const ok = await asManager('POST', '/v1/auth/totp/disable', { password: DEV_USER_PASSWORD });
    expect(ok.statusCode).toBe(204);
    expect((await passwordStep()).json().email).toBe(USER.manager);
  });
});
