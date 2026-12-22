import { z } from 'zod';

/** POST /v1/taps — sent by a reader after a card tap followed by a tag tap. */
export const TapRequest = z.object({
  /** Staff card UID. Omit for an info-only tap (tag without a card session). */
  cardUid: z.string().trim().min(4).max(64).toUpperCase().optional(),
  tagUid: z.string().trim().min(4).max(64).toUpperCase(),
  tappedAt: z.iso.datetime().optional(),
  /** Unique per physical tap, so a retried request is recorded once. */
  idempotencyKey: z.string().min(8).max(128),
});
export type TapRequest = z.infer<typeof TapRequest>;

export const TapResponse = z.object({
  outcome: z.enum([
    'CHECKED_OUT',
    'CHECKED_IN',
    'TRANSFERRED',
    'INFO',
    'REJECTED',
    'UNKNOWN_CARD',
    'UNKNOWN_TAG',
  ]),
  message: z.string(),
  assetId: z.string().optional(),
  eventId: z.string().optional(),
  /** True when this idempotency key was already recorded and nothing new happened. */
  replayed: z.boolean().default(false),
});
export type TapResponse = z.infer<typeof TapResponse>;

const destination = z.object({
  siteId: z.uuid(),
  locationId: z.uuid().nullable().default(null),
});

/** POST /v1/assets/:id/actions — the web equivalent of a tap, with an explicit action. */
export const AssetActionRequest = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('CHECK_OUT'),
    toPersonId: z.uuid(),
    forBusinessId: z.uuid().optional(),
    toSiteId: z.uuid().optional(),
    dueBackAt: z.iso.datetime().optional(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('LEND'),
    toPersonId: z.uuid(),
    forBusinessId: z.uuid(),
    toSiteId: z.uuid().optional(),
    dueBackAt: z.iso.datetime(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.enum(['CHECK_IN', 'RETURN_LEND', 'MOVE_LOCATION', 'REPAIRED']),
    to: destination.optional(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('TRANSFER'),
    toPersonId: z.uuid(),
    forBusinessId: z.uuid().optional(),
    toSiteId: z.uuid().optional(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal('SENT_FOR_REPAIR'),
    to: destination.optional(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.enum(['FAULT_REPORTED', 'RETIRED']),
    note: z.string().max(500).optional(),
  }),
]);
export type AssetActionRequest = z.infer<typeof AssetActionRequest>;

export const ApiError = z.object({
  error: z.string(),
  message: z.string(),
  code: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiError>;
