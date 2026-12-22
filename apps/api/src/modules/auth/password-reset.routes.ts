import { hashPassword } from '@fyp/db';
import {
  ApiError,
  PASSWORD_RESET_MINUTES,
  PasswordResetConfirm,
  PasswordResetRequest,
} from '@fyp/shared';
import { randomBytes } from 'node:crypto';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError } from '../../plugins/errors';
import { hashToken } from '../../plugins/session';
import { LoginLimiter } from './login-limiter';

/**
 * Password reset by email (ADR 0009). The request always answers 202, so it can't be used to
 * find out which emails have an account. The link carries a random token in its #fragment,
 * which browsers never send to a server or in a Referer; the database keeps only its hash.
 */
export const passwordResetRoutes: FastifyPluginAsyncZod = async (app) => {
  // Every request counts: 3 an hour per email, 20 per address, so the form can't flood an inbox.
  const limiter = new LoginLimiter(3, 20, 60 * 60_000);

  app.post(
    '/v1/auth/password-reset/request',
    {
      config: { auth: 'public' },
      schema: {
        tags: ['auth'],
        summary: 'Email a password reset link, if the address has an active account',
        body: PasswordResetRequest,
        response: { 202: z.null(), 429: ApiError },
      },
    },
    async (request, reply) => {
      const { email } = request.body;
      const wait = limiter.retryAfter(email, request.ip);
      if (wait > 0) {
        reply.header('retry-after', String(wait));
        throw new HttpError(429, 'TOO_MANY_ATTEMPTS', 'Too many reset requests. Try again later.');
      }
      limiter.fail(email, request.ip);

      const user = await app.db.user.findUnique({ where: { email } });
      if (user?.active) {
        const token = randomBytes(32).toString('base64url');
        // A new link replaces any earlier one.
        await app.db.$transaction([
          app.db.passwordResetToken.deleteMany({ where: { userId: user.id } }),
          app.db.passwordResetToken.create({
            data: {
              id: hashToken(token),
              userId: user.id,
              expiresAt: new Date(Date.now() + PASSWORD_RESET_MINUTES * 60_000),
            },
          }),
        ]);
        const link = `${app.config.WEB_ORIGIN}/reset-password#token=${token}`;
        // Not awaited: an SMTP round trip would make known emails answer measurably slower.
        app.mailer
          .send({
            to: user.email,
            subject: 'Reset your password',
            text: [
              'Someone asked to reset the password for this account.',
              '',
              `To choose a new password, open this link within ${PASSWORD_RESET_MINUTES} minutes:`,
              link,
              '',
              'If it wasn’t you, ignore this email: your password stays the same.',
            ].join('\n'),
          })
          .catch((err: unknown) => app.log.error({ err }, 'password reset email failed'));
      }
      return reply.code(202).send(null);
    },
  );

  app.post(
    '/v1/auth/password-reset/confirm',
    {
      config: { auth: 'public' },
      schema: {
        tags: ['auth'],
        summary: 'Set a new password with a reset link. Signs the user out everywhere.',
        body: PasswordResetConfirm,
        response: { 204: z.null(), 400: ApiError },
      },
    },
    async (request, reply) => {
      const { token, password } = request.body;
      const id = hashToken(token);
      const passwordHash = await hashPassword(password);
      await app.db.$transaction(async (tx) => {
        // Claiming the token in one conditional update makes it single use under concurrency.
        const claimed = await tx.passwordResetToken.updateMany({
          where: { id, usedAt: null, expiresAt: { gt: new Date() }, user: { active: true } },
          data: { usedAt: new Date() },
        });
        if (claimed.count === 0) {
          throw new HttpError(
            400,
            'RESET_LINK_INVALID',
            'This reset link has expired or was already used. Ask for a new one.',
          );
        }
        const { userId } = await tx.passwordResetToken.findUniqueOrThrow({ where: { id } });
        await tx.user.update({ where: { id: userId }, data: { passwordHash } });
        await tx.session.deleteMany({ where: { userId } });
        await tx.passwordResetToken.deleteMany({ where: { userId, id: { not: id } } });
      });
      return reply.code(204).send(null);
    },
  );
};
