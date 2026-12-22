import { hashPassword, verifyPassword } from '@fyp/db';
import { ApiError, LoginRequest, Me, ROLE_PERMISSIONS } from '@fyp/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError } from '../../plugins/errors';
import { currentUser, endSession, startSession } from '../../plugins/session';
import { LoginLimiter } from './login-limiter';

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const limiter = new LoginLimiter();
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
    };
  };

  app.post(
    '/v1/auth/login',
    {
      config: { auth: 'public' },
      schema: {
        tags: ['auth'],
        summary: 'Sign in with email and password; sets an httpOnly session cookie',
        body: LoginRequest,
        response: { 200: Me, 401: ApiError, 429: ApiError },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body;
      const wait = limiter.retryAfter(email, request.ip);
      if (wait > 0) {
        reply.header('retry-after', String(wait));
        throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed sign-ins. Try again later.');
      }
      const user = await app.db.user.findUnique({ where: { email } });
      const ok = await verifyPassword(password, user?.passwordHash ?? dummyHash);
      if (!user || !ok || !user.active) {
        limiter.fail(email, request.ip);
        throw new HttpError(401, 'BAD_CREDENTIALS', 'Email or password is wrong.');
      }
      limiter.succeed(email);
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
};
