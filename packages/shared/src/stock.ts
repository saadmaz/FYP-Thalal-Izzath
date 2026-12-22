import { z } from 'zod';

export const StockStatus = z.enum(['OK', 'LOW', 'OUT']);
export type StockStatus = z.infer<typeof StockStatus>;

/**
 * The one definition of stock status, used by the API, the dashboard and the alert job.
 * (The prototype used different thresholds in different places, defect #8.)
 */
export function stockStatus(qty: number, reorderLevel: number): StockStatus {
  if (qty <= 0) return 'OUT';
  if (qty <= reorderLevel) return 'LOW';
  return 'OK';
}

const LocationRef = z.object({ id: z.string(), name: z.string(), path: z.string() });

export const StockItemView = z.object({
  id: z.string(),
  sku: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  unit: z.string(),
  owner: z.object({ id: z.string(), code: z.string(), name: z.string() }).nullable(),
  reorderLevel: z.number().int(),
  maxQty: z.number().int().nullable(),
  colour: z.string().nullable(),
  /** Across all locations; the status uses this total. */
  total: z.number().int(),
  status: StockStatus,
  levels: z.array(
    z.object({
      location: LocationRef,
      site: z.object({ id: z.string(), name: z.string() }),
      qty: z.number().int(),
    }),
  ),
});
export type StockItemView = z.infer<typeof StockItemView>;

/** POST /v1/stock-items/:id/movements */
export const StockMovementRequest = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ISSUE'),
    locationId: z.uuid(),
    qty: z.number().int().min(1).max(100_000),
    toPersonId: z.uuid().optional(),
    toSiteId: z.uuid().optional(),
    note: z.string().max(500).optional(),
  }),
  z.object({
    type: z.literal('RECEIVE'),
    locationId: z.uuid(),
    qty: z.number().int().min(1).max(100_000),
    note: z.string().max(500).optional(),
  }),
  z.object({
    /** A stock count: sets the level to what was counted and records the difference. */
    type: z.literal('ADJUST'),
    locationId: z.uuid(),
    countedQty: z.number().int().min(0).max(1_000_000),
    note: z.string().max(500).optional(),
  }),
]);
export type StockMovementRequest = z.infer<typeof StockMovementRequest>;

export const StockMovementResponse = z.object({
  item: StockItemView,
  /** Null when a count matched the recorded level, so nothing changed. */
  eventId: z.string().nullable(),
  replayed: z.boolean(),
});
export type StockMovementResponse = z.infer<typeof StockMovementResponse>;
