import { z } from 'zod';
import type { AssetAction } from './custody/state-machine';
import { Role, SiteType } from './enums';

/**
 * What each role may do (HANDOFF §3). Every signed-in user may view everything; only actions
 * need a permission. LEAD actions are further limited to their own business (see `leadScoped`).
 */
export const Permission = z.enum([
  'custody.move', // check out, lend, hand over, check in, return a loan, move
  'custody.fault', // report a fault
  'custody.repair', // send for repair, mark repaired
  'custody.retire',
  'kits.manage',
  'stock.move',
  'maintenance.record',
  'alerts.ack',
  'admin', // users, people and cards, readers
]);
export type Permission = z.infer<typeof Permission>;

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  OWNER: Permission.options,
  MANAGER: Permission.options.filter((p) => p !== 'admin'),
  LEAD: ['custody.move', 'custody.fault', 'kits.manage', 'alerts.ack'],
  MAINTAINER: ['custody.fault', 'custody.repair', 'maintenance.record', 'alerts.ack'],
  STAFF: ['custody.fault'],
};

export const can = (role: Role, permission: Permission) =>
  ROLE_PERMISSIONS[role].includes(permission);

/** Roles whose custody and kit actions only apply to their own business's equipment. */
export const leadScoped = (role: Role) => role === 'LEAD';

export const ACTION_PERMISSION: Readonly<Record<AssetAction, Permission>> = {
  CHECK_OUT: 'custody.move',
  LEND: 'custody.move',
  TRANSFER: 'custody.move',
  CHECK_IN: 'custody.move',
  RETURN_LEND: 'custody.move',
  MOVE_LOCATION: 'custody.move',
  KIT_OUT: 'kits.manage',
  KIT_IN: 'kits.manage',
  FAULT_REPORTED: 'custody.fault',
  SENT_FOR_REPAIR: 'custody.repair',
  REPAIRED: 'custody.repair',
  RETIRED: 'custody.retire',
};

export const LoginRequest = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const Me = z.object({
  id: z.string(),
  email: z.string(),
  role: Role,
  person: z
    .object({ id: z.string(), name: z.string(), homeBusinessId: z.string().nullable() })
    .nullable(),
  org: z.object({ id: z.string(), slug: z.string(), name: z.string() }),
  permissions: z.array(Permission),
});
export type Me = z.infer<typeof Me>;

// ─── Admin ───

const Password = z.string().min(12, 'Use at least 12 characters.').max(200);

export const AdminUser = z.object({
  id: z.string(),
  email: z.string(),
  role: Role,
  active: z.boolean(),
  person: z.object({ id: z.string(), name: z.string() }).nullable(),
  lastLoginAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type AdminUser = z.infer<typeof AdminUser>;

export const CreateUserRequest = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  role: Role,
  personId: z.uuid().optional(),
  password: Password,
});
export type CreateUserRequest = z.infer<typeof CreateUserRequest>;

export const UpdateUserRequest = z.object({
  role: Role.optional(),
  active: z.boolean().optional(),
  personId: z.uuid().nullable().optional(),
});
export type UpdateUserRequest = z.infer<typeof UpdateUserRequest>;

export const SetPasswordRequest = z.object({ password: Password });

export const AdminPerson = z.object({
  id: z.string(),
  name: z.string(),
  jobTitle: z.string().nullable(),
  homeBusiness: z.object({ id: z.string(), name: z.string() }).nullable(),
  active: z.boolean(),
  cards: z.array(z.object({ id: z.string(), uid: z.string(), active: z.boolean() })),
  hasLogin: z.boolean(),
});
export type AdminPerson = z.infer<typeof AdminPerson>;

export const CreatePersonRequest = z.object({
  name: z.string().trim().min(1).max(100),
  jobTitle: z.string().trim().max(100).optional(),
  homeBusinessId: z.uuid().optional(),
});
export type CreatePersonRequest = z.infer<typeof CreatePersonRequest>;

export const UpdatePersonRequest = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  jobTitle: z.string().trim().max(100).nullable().optional(),
  homeBusinessId: z.uuid().nullable().optional(),
  active: z.boolean().optional(),
});
export type UpdatePersonRequest = z.infer<typeof UpdatePersonRequest>;

/** Card UIDs are stored as upper-case hex without separators. */
export const CardUid = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s:-]/g, '').toUpperCase())
  .pipe(z.string().regex(/^[0-9A-F]{8,20}$/, 'A card UID is 8–20 hex digits.'));

export const AddCardRequest = z.object({ uid: CardUid });

export const AdminReader = z.object({
  id: z.string(),
  name: z.string(),
  site: z.object({ id: z.string(), name: z.string(), type: SiteType }),
  location: z.object({ id: z.string(), path: z.string() }).nullable(),
  active: z.boolean(),
  hasKey: z.boolean(),
  lastSeenAt: z.iso.datetime().nullable(),
});
export type AdminReader = z.infer<typeof AdminReader>;

export const CreateReaderRequest = z.object({
  name: z.string().trim().min(1).max(100),
  siteId: z.uuid(),
  locationId: z.uuid().optional(),
});
export type CreateReaderRequest = z.infer<typeof CreateReaderRequest>;

export const UpdateReaderRequest = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  active: z.boolean().optional(),
});
export type UpdateReaderRequest = z.infer<typeof UpdateReaderRequest>;

/** The key is shown once, at creation or rotation; only its hash is stored. */
export const ReaderKeyResponse = z.object({ reader: AdminReader, apiKey: z.string() });
export type ReaderKeyResponse = z.infer<typeof ReaderKeyResponse>;
