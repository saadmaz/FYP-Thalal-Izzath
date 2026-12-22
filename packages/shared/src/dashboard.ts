import { z } from 'zod';
import { AssetSummary, CustodyEventView } from './assets';
import { CustodyEventType, SiteType } from './enums';
import { StockStatus } from './stock';

/** GET /v1/dashboard/summary — the KPI cards. */
export const DashboardSummary = z.object({
  assets: z.object({
    total: z.number().int(),
    available: z.number().int(),
    inUse: z.number().int(),
    overdue: z.number().int(),
    faulty: z.number().int(),
    inRepair: z.number().int(),
    lentAcrossBusinesses: z.number().int(),
  }),
  stock: z.object({
    items: z.number().int(),
    low: z.number().int(),
    out: z.number().int(),
  }),
  shelves: z.number().int(),
});
export type DashboardSummary = z.infer<typeof DashboardSummary>;

export const RackStockLine = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  unit: z.string(),
  qty: z.number().int(),
  maxQty: z.number().int().nullable(),
  reorderLevel: z.number().int(),
  status: StockStatus,
  colour: z.string().nullable(),
  owner: z.object({ id: z.string(), code: z.string(), name: z.string() }).nullable(),
});
export type RackStockLine = z.infer<typeof RackStockLine>;

export const RackBay = z.object({
  id: z.string(),
  code: z.string(),
  path: z.string(),
  /** Assets whose home is this bay, wherever they are now. */
  assets: z.array(AssetSummary),
  stock: z.array(RackStockLine),
});
export type RackBay = z.infer<typeof RackBay>;

export const RackShelf = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  path: z.string(),
  bays: z.array(RackBay),
  counts: z.object({
    items: z.number().int(),
    inStore: z.number().int(),
    out: z.number().int(),
    attention: z.number().int(),
    lowStock: z.number().int(),
  }),
});
export type RackShelf = z.infer<typeof RackShelf>;

/**
 * GET /v1/sites/:id/rack — the rack, shelves and bays of a site with their contents.
 * Shelves are listed bottom (S01) to top; bays in order along the shelf.
 */
export const RackView = z.object({
  site: z.object({ id: z.string(), code: z.string(), name: z.string(), type: SiteType }),
  racks: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      shelves: z.array(RackShelf),
    }),
  ),
});
export type RackView = z.infer<typeof RackView>;

/** GET /v1/reference — lists for filters and dialogs. */
export const ReferenceData = z.object({
  org: z.object({ id: z.string(), slug: z.string(), name: z.string() }),
  businesses: z.array(
    z.object({ id: z.string(), code: z.string(), name: z.string(), colour: z.string().nullable() }),
  ),
  sites: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      type: SiteType,
      operatingBusinessId: z.string().nullable(),
    }),
  ),
  people: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      jobTitle: z.string().nullable(),
      homeBusinessId: z.string().nullable(),
    }),
  ),
});
export type ReferenceData = z.infer<typeof ReferenceData>;

/** An audit-log row: a custody event with what it was about. */
export const AuditEvent = CustodyEventView.extend({
  asset: z.object({ id: z.string(), equipmentCode: z.string(), name: z.string() }).nullable(),
  stockItem: z.object({ id: z.string(), sku: z.string(), name: z.string() }).nullable(),
  qty: z.number().int().nullable(),
});
export type AuditEvent = z.infer<typeof AuditEvent>;

export const AuditQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.uuid().optional(),
  type: CustodyEventType.optional(),
  assetId: z.uuid().optional(),
  stockItemId: z.uuid().optional(),
  kitId: z.uuid().optional(),
  personId: z.uuid().optional(),
  businessId: z.uuid().optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
});
export type AuditQuery = z.infer<typeof AuditQuery>;

/** The audit log's filters, for a CSV or XLSX download of every matching event. */
export const AuditExportQuery = AuditQuery.omit({ limit: true, before: true }).extend({
  format: z.enum(['csv', 'xlsx']).default('csv'),
});
export type AuditExportQuery = z.infer<typeof AuditExportQuery>;

/** Most events in one download; narrow the filters or the dates for more. */
export const AUDIT_EXPORT_MAX_ROWS = 50_000;

export const AUDIT_EXPORT_COLUMNS = [
  'occurred_at',
  'recorded_at',
  'type',
  'source',
  'equipment_code',
  'asset_name',
  'sku',
  'stock_name',
  'qty',
  'from_person',
  'to_person',
  'from_site',
  'to_site',
  'from_location',
  'to_location',
  'for_business',
  'reader',
  'due_back_at',
  'note',
  'event_id',
] as const;

export const AuditPage = z.object({
  events: z.array(AuditEvent),
  /** Pass as `before` to get the next (older) page; null when there are no more. */
  nextBefore: z.string().nullable(),
});
export type AuditPage = z.infer<typeof AuditPage>;
