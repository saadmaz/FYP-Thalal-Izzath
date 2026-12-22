import { z } from 'zod';
import { AlertSeverity, AlertStatus, AlertType } from './enums';
import { stockStatus } from './stock';

export const SEVERITY_RANK: Record<AlertSeverity, number> = { INFO: 0, WARNING: 1, CRITICAL: 2 };

/** An alert that should be open right now. The scheduler reconciles these by `dedupeKey`. */
export interface DesiredAlert {
  type: AlertType;
  severity: AlertSeverity;
  dedupeKey: string;
  title: string;
  detail: string;
  assetId?: string;
  stockItemId?: string;
  readerId?: string;
}

export interface AlertThresholds {
  /** An overdue return becomes CRITICAL after this many hours. */
  overdueCriticalHours: number;
  /** A fault report raises FAULT_OPEN after this many hours unresolved. */
  faultOpenHours: number;
  /** A reader is offline after this many minutes without contact. */
  readerOfflineMinutes: number;
}

export const DEFAULT_THRESHOLDS: AlertThresholds = {
  overdueCriticalHours: 24,
  faultOpenHours: 24,
  readerOfflineMinutes: 10,
};

export interface AlertInputs {
  overdue: {
    assetId: string;
    label: string;
    holderName: string | null;
    dueBackAt: Date;
    /** The event that set the due time, so a new checkout makes a new alert. */
    checkoutEventId: string;
  }[];
  maintenance: {
    assetId: string;
    label: string;
    planId: string;
    planName: string;
    leadDays: number;
    nextDueAt: Date | null;
    intervalUses: number | null;
    usesSince: number;
    lastRecordId: string | null;
  }[];
  stock: {
    stockItemId: string;
    label: string;
    unit: string;
    total: number;
    reorderLevel: number;
  }[];
  faults: { faultId: string; assetId: string; label: string; reportedAt: Date; note: string }[];
  readers: { readerId: string; name: string; lastSeenAt: Date | null; createdAt: Date }[];
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Next service date from a day interval: last service (or first use) + interval. */
export function nextMaintenanceDue(
  intervalDays: number | null,
  lastDoneAt: Date | null,
  since: Date,
): Date | null {
  if (!intervalDays) return null;
  return new Date((lastDoneAt ?? since).getTime() + intervalDays * DAY);
}

/** A plan covers one asset, or every asset of a type. */
export function planApplies(
  plan: { assetId: string | null; assetTypeId: string | null },
  asset: { id: string; assetTypeId: string },
): boolean {
  return plan.assetId ? plan.assetId === asset.id : plan.assetTypeId === asset.assetTypeId;
}

/**
 * The last service that counts for a plan: a record for that plan, or an ad hoc record with no
 * plan. `records` must be newest first.
 */
export function lastServiceFor<R extends { assetId: string; planId: string | null }>(
  records: readonly R[],
  assetId: string,
  planId: string,
): R | null {
  return (
    records.find((r) => r.assetId === assetId && (r.planId === planId || r.planId === null)) ?? null
  );
}

export type MaintenanceState = 'OK' | 'DUE' | 'OVERDUE';

export function maintenanceState(
  nextDueAt: Date | null,
  leadDays: number,
  now: Date,
): MaintenanceState {
  if (!nextDueAt) return 'OK';
  if (now >= nextDueAt) return 'OVERDUE';
  if (nextDueAt.getTime() - now.getTime() <= leadDays * DAY) return 'DUE';
  return 'OK';
}

const day = (d: Date) => d.toISOString().slice(0, 10);

function hoursText(ms: number): string {
  const hours = Math.floor(ms / HOUR);
  return hours >= 48 ? `${Math.floor(hours / 24)} days` : `${Math.max(hours, 1)} h`;
}

/**
 * The alerts that should be open at `now` (HANDOFF §6.4). Pure: the worker gathers the inputs
 * and reconciles the result, so the rules can be tested and replayed at any simulated time.
 */
export function evaluateAlerts(
  input: AlertInputs,
  now: Date,
  t: AlertThresholds = DEFAULT_THRESHOLDS,
): DesiredAlert[] {
  const out: DesiredAlert[] = [];

  for (const a of input.overdue) {
    const late = now.getTime() - a.dueBackAt.getTime();
    if (late <= 0) continue;
    out.push({
      type: 'OVERDUE_RETURN',
      severity: late >= t.overdueCriticalHours * HOUR ? 'CRITICAL' : 'WARNING',
      dedupeKey: `overdue:${a.assetId}:${a.checkoutEventId}`,
      title: `${a.label} is overdue`,
      detail: `${a.holderName ?? 'Someone'} should have returned it ${hoursText(late)} ago.`,
      assetId: a.assetId,
    });
  }

  for (const m of input.maintenance) {
    const state = maintenanceState(m.nextDueAt, m.leadDays, now);
    if (state !== 'OK' && m.nextDueAt) {
      out.push({
        type: state === 'OVERDUE' ? 'MAINTENANCE_OVERDUE' : 'MAINTENANCE_DUE',
        severity: state === 'OVERDUE' ? 'WARNING' : 'INFO',
        // The same key for due and overdue, so the alert escalates instead of duplicating.
        dedupeKey: `maint:${m.assetId}:${m.planId}:${day(m.nextDueAt)}`,
        title: `${m.label}: ${m.planName} ${state === 'OVERDUE' ? 'overdue' : 'due soon'}`,
        detail: `Due ${day(m.nextDueAt)}.`,
        assetId: m.assetId,
      });
    } else if (m.intervalUses && m.usesSince >= m.intervalUses) {
      out.push({
        type: 'MAINTENANCE_DUE',
        severity: 'INFO',
        dedupeKey: `maint:${m.assetId}:${m.planId}:uses:${m.lastRecordId ?? 'none'}`,
        title: `${m.label}: ${m.planName} due`,
        detail: `Used ${m.usesSince} times since the last service (every ${m.intervalUses}).`,
        assetId: m.assetId,
      });
    }
  }

  for (const s of input.stock) {
    const status = stockStatus(s.total, s.reorderLevel);
    if (status === 'OK') continue;
    out.push({
      type: 'LOW_STOCK',
      severity: status === 'OUT' ? 'CRITICAL' : 'WARNING',
      dedupeKey: `stock:${s.stockItemId}`,
      title: status === 'OUT' ? `${s.label} is out of stock` : `${s.label} is low`,
      detail: `${s.total} ${s.unit} left; reorder at ${s.reorderLevel}.`,
      stockItemId: s.stockItemId,
    });
  }

  for (const f of input.faults) {
    const age = now.getTime() - f.reportedAt.getTime();
    if (age < t.faultOpenHours * HOUR) continue;
    out.push({
      type: 'FAULT_OPEN',
      severity: 'WARNING',
      dedupeKey: `fault:${f.faultId}`,
      title: `${f.label} has an open fault`,
      detail: `Reported ${hoursText(age)} ago: ${f.note}`,
      assetId: f.assetId,
    });
  }

  for (const r of input.readers) {
    const seen = r.lastSeenAt ?? r.createdAt;
    const silent = now.getTime() - seen.getTime();
    if (silent < t.readerOfflineMinutes * 60_000) continue;
    out.push({
      type: 'READER_OFFLINE',
      severity: 'WARNING',
      dedupeKey: `reader:${r.readerId}`,
      title: `${r.name} is offline`,
      detail: r.lastSeenAt ? `No contact for ${hoursText(silent)}.` : 'It has never connected.',
      readerId: r.readerId,
    });
  }

  return out;
}

export const AlertView = z.object({
  id: z.string(),
  type: AlertType,
  severity: AlertSeverity,
  status: AlertStatus,
  title: z.string(),
  detail: z.string().nullable(),
  asset: z.object({ id: z.string(), equipmentCode: z.string(), name: z.string() }).nullable(),
  stockItem: z.object({ id: z.string(), sku: z.string(), name: z.string() }).nullable(),
  reader: z.object({ id: z.string(), name: z.string() }).nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  acknowledgedAt: z.iso.datetime().nullable(),
  resolvedAt: z.iso.datetime().nullable(),
});
export type AlertView = z.infer<typeof AlertView>;

export const AlertListQuery = z.object({
  /** `active` = OPEN or ACKNOWLEDGED. */
  status: z.enum(['active', 'OPEN', 'ACKNOWLEDGED', 'RESOLVED']).default('active'),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});
export type AlertListQuery = z.infer<typeof AlertListQuery>;

/** GET /v1/maintenance/due — one row per asset and plan that applies to it. */
export const MaintenanceDueItem = z.object({
  asset: z.object({ id: z.string(), equipmentCode: z.string(), name: z.string() }),
  plan: z.object({ id: z.string(), name: z.string(), intervalDays: z.number().int().nullable() }),
  lastDoneAt: z.iso.datetime().nullable(),
  nextDueAt: z.iso.datetime().nullable(),
  state: z.enum(['OK', 'DUE', 'OVERDUE']),
});
export type MaintenanceDueItem = z.infer<typeof MaintenanceDueItem>;

export const MaintenanceRecordRequest = z.object({
  assetId: z.uuid(),
  planId: z.uuid().optional(),
  performedAt: z.iso.datetime().optional(),
  performedById: z.uuid().optional(),
  notes: z.string().max(1000).optional(),
});
export type MaintenanceRecordRequest = z.infer<typeof MaintenanceRecordRequest>;
