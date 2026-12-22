import { hashPassword, verifyPassword } from '@fyp/db';
import {
  ApiError,
  LoginRequest,
  LoginResponse,
  Me,
  ROLE_PERMISSIONS,
  RecoveryCodesResponse,
  TotpDisableRequest,
  TotpEnableRequest,
  TotpLoginRequest,
  TotpSetupResponse,
} from '@fyp/shared';
import type { FastifyReply } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { SecretBox } from '../../lib/secret-box';
import { newTotpSecret, otpauthUrl, verifyTotp } from '../../lib/totp';
import { HttpError } from '../../plugins/errors';
import { currentUser, endSession, startSession } from '../../plugins/session';
import { LoginLimiter } from './login-limiter';
import { MfaChallenges } from './mfa-challenges';
import { hashRecoveryCode, newRecoveryCodes } from './recovery-codes';

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const limiter = new LoginLimiter();
  const challenges = new MfaChallenges();
  const box = SecretBox.fromConfig(app.config.TOTP_ENCRYPTION_KEY);
  // Compared against when the email is unknown, so a miss takes as long as a wrong password.
  const dummyHash = await hashPassword('timing-equaliser');

  const loadMe = async (userId: string): Promise<Me> => {
    const u = await app.db.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        person: { select: { id: true, displayName: true, homeBusinessId: true } },
        org: { select: { id: true, slug: true, name: true } },
      },
    });
    return {
      id: u.id,
      email: u.email,
      role: u.role,
      person: u.person
        ? { id: u.person.id, name: u.person.displayName, homeBusinessId: u.person.homeBusinessId }
        : null,
      org: u.org,
      permissions: [...ROLE_PERMISSIONS[u.role]],
      totpEnabled: u.totpEnabled,
    };
  };

  const refuseIfLimited = (email: string, ip: string, reply: FastifyReply) => {
    const wait = limiter.retryAfter(email, ip);
    if (wait > 0) {
      reply.header('retry-after', String(wait));
      throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed sign-ins. Try again later.');
    }
  };

  app.post(
    '/v1/auth/login',
    {
      config: { auth: 'public' },
      schema: {
        tags: ['auth'],
        summary:
          'Sign in with email and password. Sets an httpOnly session cookie, or asks for an authenticator code first.',
        body: LoginRequest,
        response: { 200: LoginResponse, 401: ApiError, 429: ApiError },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      refuseIfLimited(email, request.ip, reply);
      const user = await app.db.user.findUnique({ where: { email } });
      const ok = await verifyPassword(password, user?.passwordHash ?? dummyHash);
      if (!user || !ok || !user.active) {
        limiter.fail(email, request.ip);
        throw new HttpError(401, 'BAD_CREDENTIALS', 'Email or password is wrong.');
      }
      if (user.totpEnabled) {
        return { mfaRequired: true as const, challenge: challenges.create(user.id, user.email) };
      }
      limiter.succeed(email);
      await app.db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await startSession(app, reply, user.id);
      return loadMe(user.id);
    },
  );

  app.post(
    '/v1/auth/login/totp',
    {
      config: { auth: 'public' },
      schema: {
        tags: ['auth'],
        summary: 'Second sign-in step: an authenticator code or a recovery code',
        body: TotpLoginRequest,
        response: { 200: Me, 401: ApiError, 429: ApiError },
      },
    },
    async (request, reply) => {
      const { challenge, code } = request.body;
      const pending = challenges.get(challenge);
      if (!pending) {
        throw new HttpError(401, 'CHALLENGE_EXPIRED', 'That took too long. Sign in again.');
      }
      refuseIfLimited(pending.email, request.ip, reply);
      const user = await app.db.user.findUnique({ where: { id: pending.userId } });
      if (!user?.active || !user.totpEnabled || !user.totpSecret) {
        challenges.end(challenge);
        throw new HttpError(401, 'CHALLENGE_EXPIRED', 'Sign in again.');
      }

      let accepted = false;
      const step = verifyTotp(box.open(user.totpSecret), code, { lastStep: user.totpLastStep });
      if (step !== null) {
        // Conditional, so two requests with the same code can't both get in.
        const claimed = await app.db.user.updateMany({
          where: { id: user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
          data: { totpLastStep: step },
        });
        accepted = claimed.count === 1;
      } else if (!/^\d{6}$/.test(code)) {
        const used = await app.db.recoveryCode.updateMany({
          where: { userId: user.id, codeHash: hashRecoveryCode(code), usedAt: null },
          data: { usedAt: new Date() },
        });
        accepted = used.count === 1;
      }
      if (!accepted) {
        challenges.fail(challenge);
        limiter.fail(pending.email, request.ip);
        throw new HttpError(401, 'BAD_CODE', 'That code is wrong or was already used.');
      }

      challenges.end(challenge);
      limiter.succeed(pending.email);
      await app.db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await startSession(app, reply, user.id);
      return loadMe(user.id);
    },
  );

  app.post(
    '/v1/auth/logout',
    {
      config: { auth: 'public' },
      schema: { tags: ['auth'], summary: 'Sign out', response: { 204: z.null() } },
    },
    async (request, reply) => {
      await endSession(app, request, reply);
      return reply.code(204).send(null);
    },
  );

  app.get(
    '/v1/auth/me',
    {
      schema: {
        tags: ['auth'],
        summary: 'The signed-in user, role and permissions',
        response: { 200: Me, 401: ApiError },
      },
    },
    async (request) => loadMe(currentUser(request).id),
  );

  // ─── Two-factor enrolment, by the signed-in user ───

  app.post(
    '/v1/auth/totp/setup',
    {
      schema: {
        tags: ['auth'],
        summary: 'Start setting up an authenticator app: a new secret and its QR code link',
        response: { 200: TotpSetupResponse, 409: ApiError },
      },
    },
    async (request) => {
      const { id } = currentUser(request);
      const user = await app.db.user.findUniqueOrThrow({ where: { id }, include: { org: true } });
      if (user.totpEnabled) {
        throw new HttpError(409, 'TOTP_ALREADY_ON', 'Two-factor sign-in is already on.');
      }
      const secret = newTotpSecret();
      // Kept but not enforced until a first code proves the app has it.
      await app.db.user.update({
        where: { id },
        data: { totpSecret: box.seal(secret), totpLastStep: null },
      });
      return { secret, otpauthUrl: otpauthUrl(secret, user.email, user.org.name) };
    },
  );

  app.post(
    '/v1/auth/totp/enable',
    {
      schema: {
        tags: ['auth'],
        summary:
          'Confirm the app with its first code; turns two-factor on and returns recovery codes',
        body: TotpEnableRequest,
        response: { 200: RecoveryCodesResponse, 400: ApiError, 409: ApiError },
      },
    },
    async (request) => {
      const { id } = currentUser(request);
      const user = await app.db.user.findUniqueOrThrow({ where: { id } });
      if (user.totpEnabled) {
        throw new HttpError(409, 'TOTP_ALREADY_ON', 'Two-factor sign-in is already on.');
      }
      if (!user.totpSecret) {
        throw new HttpError(409, 'TOTP_NOT_SET_UP', 'Start the set-up first.');
      }
      const step = verifyTotp(box.open(user.totpSecret), request.body.code);
      if (step === null) {
        throw new HttpError(400, 'BAD_CODE', 'That code is wrong. Check the time on your phone.');
      }
      const codes = newRecoveryCodes();
      await app.db.$transaction([
        app.db.user.update({ where: { id }, data: { totpEnabled: true, totpLastStep: step } }),
        app.db.recoveryCode.deleteMany({ where: { userId: id } }),
        app.db.recoveryCode.createMany({
          data: codes.map((c) => ({ userId: id, codeHash: hashRecoveryCode(c) })),
        }),
      ]);
      return { recoveryCodes: codes };
    },
  );

  app.post(
    '/v1/auth/totp/disable',
    {
      schema: {
        tags: ['auth'],
        summary: 'Turn two-factor sign-in off (needs the password)',
        body: TotpDisableRequest,
        response: { 204: z.null(), 401: ApiError },
      },
    },
    async (request, reply) => {
      const { id } = currentUser(request);
      const user = await app.db.user.findUniqueOrThrow({ where: { id } });
      if (!(await verifyPassword(request.body.password, user.passwordHash))) {
        throw new HttpError(401, 'BAD_CREDENTIALS', 'That password is wrong.');
      }
      await app.db.$transaction([
        app.db.user.update({
          where: { id },
          data: { totpEnabled: false, totpSecret: null, totpLastStep: null },
        }),
        app.db.recoveryCode.deleteMany({ where: { userId: id } }),
      ]);
      return reply.code(204).send(null);
    },
  );
};
