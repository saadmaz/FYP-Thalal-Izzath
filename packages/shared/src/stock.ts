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
