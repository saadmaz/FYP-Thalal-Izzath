import type { Role } from '@fyp/shared';
import { can, type Permission } from '@fyp/shared';
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { HttpError } from './errors';

export const SESSION_COOKIE = 'fyp_session';

export interface UserContext {
  id: string;
  orgId: string;
  email: string;
  role: Role;
  personId: string | null;
  /** The linked person's home business: the scope of a LEAD. */
  homeBusinessId: string | null;
  sessionId: string;
}

/** Who may call a route: a signed-in user (default), a reader key, or anyone. */
export type RouteAuth = 'user' | 'reader' | 'public';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

function readCookie(request: FastifyRequest, name: string): string | null {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

function cookieHeader(app: FastifyInstance, value: string, maxAgeSeconds: number) {
  const secure = app.config.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

/** Creates a session and sets its cookie. The cookie holds a random token; the DB its hash. */
export async function startSession(app: FastifyInstance, reply: FastifyReply, userId: string) {
  const token = randomBytes(32).toString('base64url');
  const ttl = app.config.SESSION_TTL_HOURS * 3600;
  await app.db.session.create({
    data: { id: hashToken(token), userId, expiresAt: new Date(Date.now() + ttl * 1000) },
  });
  reply.header('set-cookie', cookieHeader(app, token, ttl));
}

export async function endSession(
  app: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) await app.db.session.deleteMany({ where: { id: hashToken(token) } });
  reply.header('set-cookie', cookieHeader(app, '', 0));
}

/**
 * Loads the user for a session cookie, or null. Sessions slide: each use moves the expiry
 * forward, at most once a minute to keep writes down.
 */
async function loadUser(
  app: FastifyInstance,
  request: FastifyRequest,
): Promise<UserContext | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const id = hashToken(token);
  const session = await app.db.session.findUnique({
    where: { id },
    include: { user: { include: { person: { select: { homeBusinessId: true, active: true } } } } },
  });
  const now = Date.now();
  if (!session || session.expiresAt.getTime() <= now || !session.user.active) return null;
  if (now - session.lastSeenAt.getTime() > 60_000) {
    await app.db.session.update({
      where: { id },
      data: {
        lastSeenAt: new Date(now),
        expiresAt: new Date(now + app.config.SESSION_TTL_HOURS * 3_600_000),
      },
    });
  }
  const u = session.user;
  return {
    id: u.id,
    orgId: u.orgId,
    email: u.email,
    role: u.role,
    personId: u.personId,
    homeBusinessId: u.person?.homeBusinessId ?? null,
    sessionId: id,
  };
}

/**
 * Every /v1 route needs a signed-in user unless its config says `auth: 'reader'` (reader key,
 * checked by the route) or `auth: 'public'`. A reader key therefore opens nothing but its routes.
 */
export function registerSessionAuth(app: FastifyInstance) {
  app.addHook('onRequest', async (request) => {
    if (!request.url.startsWith('/v1/')) return;
    const auth = request.routeOptions.config.auth ?? 'user';
    if (auth !== 'user') return;
    const user = await loadUser(app, request);
    if (!user) throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    request.user = user;
  });
}

/** The signed-in user. Only valid on routes with the default `auth: 'user'`. */
export function currentUser(request: FastifyRequest): UserContext {
  if (!request.user) throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
  return request.user;
}

export function requirePermission(request: FastifyRequest, permission: Permission): UserContext {
  const user = currentUser(request);
  if (!can(user.role, permission)) {
    throw new HttpError(403, 'FORBIDDEN', 'Your role does not allow this.');
  }
  return user;
}

/** A LEAD may act only on equipment their business owns or is using. */
export function requireInScope(user: UserContext, businessIds: (string | null | undefined)[]) {
  if (user.role !== 'LEAD') return;
  if (!user.homeBusinessId || !businessIds.includes(user.homeBusinessId)) {
    throw new HttpError(403, 'OUT_OF_SCOPE', 'That belongs to another business.');
  }
}
