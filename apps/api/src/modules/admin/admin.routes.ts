import { Prisma, generateReaderKey, hashPassword, hashReaderKey } from '@fyp/db';
import {
  AddCardRequest,
  AdminPerson,
  AdminReader,
  AdminUser,
  ApiError,
  CreatePersonRequest,
  CreateReaderRequest,
  CreateUserRequest,
  ReaderKeyResponse,
  SetPasswordRequest,
  UpdatePersonRequest,
  UpdateReaderRequest,
  UpdateUserRequest,
} from '@fyp/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { HttpError, notFound } from '../../plugins/errors';
import { requirePermission } from '../../plugins/session';
import { References, type DbClient } from '../references';

const IdParams = z.object({ id: z.uuid() });
const errors = { 403: ApiError, 404: ApiError, 409: ApiError, 422: ApiError };

const userInclude = { person: { select: { id: true, displayName: true } } } as const;
type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

const toAdminUser = (u: UserRow): AdminUser => ({
  id: u.id,
  email: u.email,
  role: u.role,
  active: u.active,
  person: u.person ? { id: u.person.id, name: u.person.displayName } : null,
  lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  createdAt: u.createdAt.toISOString(),
  totpEnabled: u.totpEnabled,
});

const personInclude = {
  homeBusiness: { select: { id: true, name: true } },
  credentials: { select: { id: true, uid: true, active: true }, orderBy: { createdAt: 'asc' } },
  user: { select: { id: true } },
} satisfies Prisma.PersonInclude;
type PersonRow = Prisma.PersonGetPayload<{ include: typeof personInclude }>;

const toAdminPerson = (p: PersonRow): AdminPerson => ({
  id: p.id,
  name: p.displayName,
  jobTitle: p.jobTitle,
  homeBusiness: p.homeBusiness,
  active: p.active,
  cards: p.credentials,
  hasLogin: p.user !== null,
});

const readerInclude = {
  site: { select: { id: true, name: true, type: true } },
  location: { select: { id: true, path: true } },
} satisfies Prisma.ReaderInclude;
type ReaderRow = Prisma.ReaderGetPayload<{ include: typeof readerInclude }>;

const toAdminReader = (r: ReaderRow): AdminReader => ({
  id: r.id,
  name: r.name,
  site: r.site,
  location: r.location,
  active: r.active,
  hasKey: r.apiKeyHash !== null,
  lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
});

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

/**
 * Owner-only administration (HANDOFF §3): login accounts, people and their cards, readers.
 * Records are deactivated rather than deleted, because the custody log refers to them.
 */
export const adminRoutes: FastifyPluginAsyncZod = async (app) => {
  const admin = (request: FastifyRequest) => requirePermission(request, 'admin');

  async function personInOrg(db: DbClient, orgId: string, id: string) {
    const person = await db.person.findFirst({ where: { id, orgId } });
    if (!person) throw new HttpError(422, 'UNKNOWN_PERSON', 'That person does not exist.');
    return person;
  }

  /** Keeps at least one active owner, so nobody locks the organisation out of admin. */
  async function assertOwnerRemains(db: DbClient, orgId: string, exceptUserId: string) {
    const owners = await db.user.count({
      where: { orgId, role: 'OWNER', active: true, NOT: { id: exceptUserId } },
    });
    if (owners === 0) {
      throw new HttpError(409, 'LAST_OWNER', 'The organisation needs at least one active owner.');
    }
  }

  // ─── Users ───

  app.get(
    '/v1/admin/users',
    {
      schema: {
        tags: ['admin'],
        summary: 'Login accounts',
        response: { 200: z.array(AdminUser), ...errors },
      },
    },
    async (request) => {
      const { orgId } = admin(request);
      const users = await app.db.user.findMany({
        where: { orgId },
        include: userInclude,
        orderBy: { email: 'asc' },
      });
      return users.map(toAdminUser);
    },
  );

  app.post(
    '/v1/admin/users',
    {
      schema: {
        tags: ['admin'],
        summary: 'Create a login account',
        body: CreateUserRequest,
        response: { 201: AdminUser, ...errors },
      },
    },
    async (request, reply) => {
      const { orgId } = admin(request);
      const body = request.body;
      if (body.personId) await personInOrg(app.db, orgId, body.personId);
      try {
        const user = await app.db.user.create({
          data: {
            orgId,
            email: body.email,
            role: body.role,
            personId: body.personId ?? null,
            passwordHash: await hashPassword(body.password),
          },
          include: userInclude,
        });
        return reply.code(201).send(toAdminUser(user));
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new HttpError(
            409,
            'ALREADY_EXISTS',
            'That email, or that person, already has a login.',
          );
        }
        throw err;
      }
    },
  );

  app.patch(
    '/v1/admin/users/:id',
    {
      schema: {
        tags: ['admin'],
        summary: 'Change role, link to a person, or (de)activate. Signs the user out everywhere.',
        params: IdParams,
        body: UpdateUserRequest,
        response: { 200: AdminUser, ...errors },
      },
    },
    async (request) => {
      const { orgId } = admin(request);
      const body = request.body;
      const user = await app.db.user.findFirst({ where: { id: request.params.id, orgId } });
      if (!user) throw notFound('User');
      if (body.personId) await personInOrg(app.db, orgId, body.personId);
      try {
        const updated = await app.db.$transaction(async (tx) => {
          const losesOwner =
            user.role === 'OWNER' &&
            ((body.role && body.role !== 'OWNER') || body.active === false);
          if (losesOwner) await assertOwnerRemains(tx, orgId, user.id);
          const row = await tx.user.update({
            where: { id: user.id },
            data: { role: body.role, active: body.active, personId: body.personId },
            include: userInclude,
          });
          // A changed role or a deactivation applies at once, not at the next sign-in.
          await tx.session.deleteMany({ where: { userId: user.id } });
          return row;
        });
        return toAdminUser(updated);
      } catch (err) {
        if (isUniqueViolation(err))
          throw new HttpError(409, 'ALREADY_EXISTS', 'That person already has a login.');
        throw err;
      }
    },
  );

  app.post(
    '/v1/admin/users/:id/password',
    {
      schema: {
        tags: ['admin'],
        summary: 'Set a new password. Signs the user out everywhere.',
        params: IdParams,
        body: SetPasswordRequest,
        response: { 204: z.null(), ...errors },
      },
    },
    async (request, reply) => {
      const { orgId } = admin(request);
      const user = await app.db.user.findFirst({ where: { id: request.params.id, orgId } });
      if (!user) throw notFound('User');
      const passwordHash = await hashPassword(request.body.password);
      await app.db.$transaction([
        app.db.user.update({ where: { id: user.id }, data: { passwordHash } }),
        app.db.session.deleteMany({ where: { userId: user.id } }),
      ]);
      return reply.code(204).send(null);
    },
  );

  app.post(
    '/v1/admin/users/:id/totp/reset',
    {
      schema: {
        tags: ['admin'],
        summary:
          'Turn off two-factor sign-in for a user who lost their phone. Signs them out everywhere.',
        params: IdParams,
        response: { 204: z.null(), ...errors },
      },
    },
    async (request, reply) => {
      const { orgId } = admin(request);
      const user = await app.db.user.findFirst({ where: { id: request.params.id, orgId } });
      if (!user) throw notFound('User');
      await app.db.$transaction([
        app.db.user.update({
          where: { id: user.id },
          data: { totpEnabled: false, totpSecret: null, totpLastStep: null },
        }),
        app.db.recoveryCode.deleteMany({ where: { userId: user.id } }),
        app.db.session.deleteMany({ where: { userId: user.id } }),
      ]);
      return reply.code(204).send(null);
    },
  );

  // ─── People and cards ───

  app.get(
    '/v1/admin/people',
    {
      schema: {
        tags: ['admin'],
        summary: 'Staff and their cards',
        response: { 200: z.array(AdminPerson), ...errors },
      },
    },
    async (request) => {
      const { orgId } = admin(request);
      const people = await app.db.person.findMany({
        where: { orgId },
        include: personInclude,
        orderBy: { displayName: 'asc' },
      });
      return people.map(toAdminPerson);
    },
  );

  app.post(
    '/v1/admin/people',
    {
      schema: {
        tags: ['admin'],
        summary: 'Add a member of staff',
        body: CreatePersonRequest,
        response: { 201: AdminPerson, ...errors },
      },
    },
    async (request, reply) => {
      const { orgId } = admin(request);
      const body = request.body;
      const homeBusinessId = body.homeBusinessId
        ? await new References(app.db, orgId).business(body.homeBusinessId)
        : null;
      const person = await app.db.person.create({
        data: { orgId, displayName: body.name, jobTitle: body.jobTitle || null, homeBusinessId },
        include: personInclude,
      });
      return reply.code(201).send(toAdminPerson(person));
    },
  );

  app.patch(
    '/v1/admin/people/:id',
    {
      schema: {
        tags: ['admin'],
        summary: 'Edit or (de)activate a member of staff',
        params: IdParams,
        body: UpdatePersonRequest,
        response: { 200: AdminPerson, ...errors },
      },
    },
    async (request) => {
      const { orgId } = admin(request);
      const body = request.body;
      await personInOrg(app.db, orgId, request.params.id);
      if (body.homeBusinessId) await new References(app.db, orgId).business(body.homeBusinessId);
      const person = await app.db.person.update({
        where: { id: request.params.id },
        data: {
          displayName: body.name,
          jobTitle: body.jobTitle,
          homeBusinessId: body.homeBusinessId,
          active: body.active,
        },
        include: personInclude,
      });
      return toAdminPerson(person);
    },
  );

  app.post(
    '/v1/admin/people/:id/cards',
    {
      schema: {
        tags: ['admin'],
        summary: 'Register a staff card UID',
        params: IdParams,
        body: AddCardRequest,
        response: { 201: AdminPerson, ...errors },
      },
    },
    async (request, reply) => {
      const { orgId } = admin(request);
      await personInOrg(app.db, orgId, request.params.id);
      const { uid } = request.body;
      const [card, tag] = await Promise.all([
        app.db.credential.findUnique({ where: { orgId_uid: { orgId, uid } } }),
        app.db.tag.count({ where: { orgId, uid } }),
      ]);
      // A UID must mean one thing to the reader: a person or an asset, never both.
      if (card || tag) {
        throw new HttpError(409, 'UID_IN_USE', 'That UID is already registered to a card or tag.');
      }
      await app.db.credential.create({ data: { orgId, personId: request.params.id, uid } });
      const person = await app.db.person.findUniqueOrThrow({
        where: { id: request.params.id },
        include: personInclude,
      });
      return reply.code(201).send(toAdminPerson(person));
    },
  );

  app.post(
    '/v1/admin/cards/:id/retire',
    {
      schema: {
        tags: ['admin'],
        summary: 'Retire a lost or replaced card (it stops working at once)',
        params: IdParams,
        response: { 200: AdminPerson, ...errors },
      },
    },
    async (request) => {
      const { orgId } = admin(request);
      const card = await app.db.credential.findFirst({ where: { id: request.params.id, orgId } });
      if (!card) throw notFound('Card');
      await app.db.credential.update({
        where: { id: card.id },
        data: { active: false, retiredAt: card.retiredAt ?? new Date() },
      });
      const person = await app.db.person.findUniqueOrThrow({
        where: { id: card.personId },
        include: personInclude,
      });
      return toAdminPerson(person);
    },
  );

  // ─── Readers ───

  app.get(
    '/v1/admin/readers',
    {
      schema: {
        tags: ['admin'],
        summary: 'NFC readers',
        response: { 200: z.array(AdminReader), ...errors },
      },
    },
    async (request) => {
      const { orgId } = admin(request);
      const readers = await app.db.reader.findMany({
        where: { orgId },
        include: readerInclude,
        orderBy: { name: 'asc' },
      });
      return readers.map(toAdminReader);
    },
  );

  app.post(
    '/v1/admin/readers',
    {
      schema: {
        tags: ['admin'],
        summary: 'Register a reader. The API key is returned once; store it on the reader.',
        body: CreateReaderRequest,
        response: { 201: ReaderKeyResponse, ...errors },
      },
    },
    async (request, reply) => {
      const { orgId } = admin(request);
      const body = request.body;
      const refs = new References(app.db, orgId);
      await refs.site(body.siteId);
      if (body.locationId)
        await refs.destination({ siteId: body.siteId, locationId: body.locationId }, null);
      const apiKey = generateReaderKey();
      const reader = await app.db.reader.create({
        data: {
          orgId,
          name: body.name,
          siteId: body.siteId,
          locationId: body.locationId ?? null,
          apiKeyHash: hashReaderKey(apiKey),
        },
        include: readerInclude,
      });
      return reply.code(201).send({ reader: toAdminReader(reader), apiKey });
    },
  );

  app.post(
    '/v1/admin/readers/:id/key',
    {
      schema: {
        tags: ['admin'],
        summary: 'Issue a new key; the old one stops working at once',
        params: IdParams,
        response: { 200: ReaderKeyResponse, ...errors },
      },
    },
    async (request) => {
      const { orgId } = admin(request);
      const existing = await app.db.reader.findFirst({ where: { id: request.params.id, orgId } });
      if (!existing) throw notFound('Reader');
      const apiKey = generateReaderKey();
      const reader = await app.db.reader.update({
        where: { id: existing.id },
        data: { apiKeyHash: hashReaderKey(apiKey) },
        include: readerInclude,
      });
      return { reader: toAdminReader(reader), apiKey };
    },
  );

  app.patch(
    '/v1/admin/readers/:id',
    {
      schema: {
        tags: ['admin'],
        summary: 'Rename or (de)activate a reader',
        params: IdParams,
        body: UpdateReaderRequest,
        response: { 200: AdminReader, ...errors },
      },
    },
    async (request) => {
      const { orgId } = admin(request);
      const existing = await app.db.reader.findFirst({ where: { id: request.params.id, orgId } });
      if (!existing) throw notFound('Reader');
      const reader = await app.db.reader.update({
        where: { id: existing.id },
        data: { name: request.body.name, active: request.body.active },
        include: readerInclude,
      });
      return toAdminReader(reader);
    },
  );
};
