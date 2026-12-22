import type { AssetStatus, CustodyEventType, EventSource, Role, StockStatus } from '@fyp/shared';

export const STATUS_LABEL: Record<AssetStatus, string> = {
  AVAILABLE: 'In store',
  IN_USE: 'Out',
  FAULTY: 'Faulty',
  IN_REPAIR: 'In repair',
  RETIRED: 'Retired',
};

export const STOCK_LABEL: Record<StockStatus, string> = {
  OK: 'In stock',
  LOW: 'Low stock',
  OUT: 'Out of stock',
};

export const EVENT_LABEL: Record<CustodyEventType, string> = {
  CHECK_OUT: 'Checked out',
  CHECK_IN: 'Checked in',
  TRANSFER: 'Handed over',
  LEND: 'Lent',
  RETURN_LEND: 'Loan returned',
  MOVE_LOCATION: 'Moved',
  KIT_OUT: 'Out in crate',
  KIT_IN: 'Back in crate',
  FAULT_REPORTED: 'Fault reported',
  SENT_FOR_REPAIR: 'Sent for repair',
  REPAIRED: 'Repaired',
  RETIRED: 'Retired',
  STOCK_ISSUE: 'Stock issued',
  STOCK_RECEIVE: 'Stock received',
  STOCK_ADJUST: 'Stock adjusted',
};

export const SOURCE_LABEL: Record<EventSource, string> = {
  NFC_READER: 'NFC reader',
  WEB: 'Web',
  MOBILE_WEB_NFC: 'Phone tap',
  IMPORT: 'Import',
  SYSTEM: 'System',
};

export type Tone = 'green' | 'amber' | 'grey' | 'rose' | 'blue';

export const STATUS_TONE: Record<AssetStatus, Tone> = {
  AVAILABLE: 'green',
  IN_USE: 'grey',
  FAULTY: 'rose',
  IN_REPAIR: 'amber',
  RETIRED: 'grey',
};

export const STOCK_TONE: Record<StockStatus, Tone> = { OK: 'green', LOW: 'amber', OUT: 'rose' };

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

/** "in 3 hours", "2 days ago", "now". */
export function relativeTime(iso: string, now = Date.now()): string {
  const diff = new Date(iso).getTime() - now;
  for (const [unit, ms] of UNITS) {
    if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return 'now';
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: 'Owner',
  MANAGER: 'Store manager',
  LEAD: 'Team lead',
  STAFF: 'Staff',
  MAINTAINER: 'Maintenance',
};
