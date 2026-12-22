import { z } from 'zod';
import { AssetStatus, CustodyEventType, EventSource, SiteType } from './enums';

const Ref = z.object({ id: z.string(), name: z.string() });
const BusinessRef = Ref.extend({ code: z.string() });
const SiteRef = Ref.extend({ code: z.string(), type: SiteType });
const LocationRef = Ref.extend({ path: z.string() });

export const AssetSummary = z.object({
  id: z.string(),
  equipmentCode: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  colour: z.string().nullable(),
  assetType: z.object({ code: z.string(), name: z.string() }),
  owner: BusinessRef,
  status: AssetStatus,
  holder: Ref.nullable(),
  usingBusiness: BusinessRef.nullable(),
  site: SiteRef.nullable(),
  location: LocationRef.nullable(),
  homeLocation: LocationRef.nullable(),
  dueBackAt: z.iso.datetime().nullable(),
  overdue: z.boolean(),
  kitId: z.string().nullable(),
});
export type AssetSummary = z.infer<typeof AssetSummary>;

export const AssetDetail = AssetSummary.extend({
  serialNumber: z.string().nullable(),
  tags: z.array(
    z.object({ id: z.string(), uid: z.string(), kind: z.enum(['NFC', 'QR']), active: z.boolean() }),
  ),
  availableActions: z.array(z.string()),
});
export type AssetDetail = z.infer<typeof AssetDetail>;

export const AssetListQuery = z.object({
  status: AssetStatus.optional(),
  ownerBusinessId: z.uuid().optional(),
  usingBusinessId: z.uuid().optional(),
  siteId: z.uuid().optional(),
  holderPersonId: z.uuid().optional(),
  overdue: z.stringbool().optional(),
  q: z.string().trim().min(1).max(100).optional(),
});
export type AssetListQuery = z.infer<typeof AssetListQuery>;

export const CustodyEventView = z.object({
  id: z.string(),
  type: CustodyEventType,
  occurredAt: z.iso.datetime(),
  recordedAt: z.iso.datetime(),
  source: EventSource,
  fromPerson: Ref.nullable(),
  toPerson: Ref.nullable(),
  fromSite: Ref.nullable(),
  toSite: Ref.nullable(),
  fromLocation: LocationRef.nullable(),
  toLocation: LocationRef.nullable(),
  forBusiness: BusinessRef.nullable(),
  reader: Ref.nullable(),
  dueBackAt: z.iso.datetime().nullable(),
  note: z.string().nullable(),
});
export type CustodyEventView = z.infer<typeof CustodyEventView>;

export const HistoryQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** Return events older than this event id (for paging back through history). */
  before: z.uuid().optional(),
});
export type HistoryQuery = z.infer<typeof HistoryQuery>;

export const AssetActionResponse = z.object({
  asset: AssetDetail,
  eventId: z.string(),
  replayed: z.boolean(),
});
export type AssetActionResponse = z.infer<typeof AssetActionResponse>;
