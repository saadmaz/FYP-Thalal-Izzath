import { z } from 'zod';

// Domain vocabulary from HANDOFF.md §6. Transition rules arrive with the custody core (Phase 2).

export const AssetStatus = z.enum(['AVAILABLE', 'IN_USE', 'FAULTY', 'IN_REPAIR', 'RETIRED']);
export type AssetStatus = z.infer<typeof AssetStatus>;

export const CustodyEventType = z.enum([
  'CHECK_OUT',
  'CHECK_IN',
  'TRANSFER',
  'LEND',
  'RETURN_LEND',
  'MOVE_LOCATION',
  'KIT_OUT',
  'KIT_IN',
  'STOCK_ISSUE',
  'STOCK_RECEIVE',
  'STOCK_ADJUST',
  'FAULT_REPORTED',
  'SENT_FOR_REPAIR',
  'REPAIRED',
  'RETIRED',
]);
export type CustodyEventType = z.infer<typeof CustodyEventType>;

export const EventSource = z.enum(['NFC_READER', 'WEB', 'MOBILE_WEB_NFC', 'IMPORT', 'SYSTEM']);
export type EventSource = z.infer<typeof EventSource>;

export const SiteType = z.enum(['HUB', 'OUTLET', 'VEHICLE', 'CLIENT_SITE']);
export type SiteType = z.infer<typeof SiteType>;

export const Role = z.enum(['OWNER', 'MANAGER', 'LEAD', 'STAFF', 'MAINTAINER']);
export type Role = z.infer<typeof Role>;

export const AlertType = z.enum([
  'OVERDUE_RETURN',
  'MAINTENANCE_DUE',
  'MAINTENANCE_OVERDUE',
  'LOW_STOCK',
  'FAULT_OPEN',
  'READER_OFFLINE',
]);
export type AlertType = z.infer<typeof AlertType>;

export const AlertSeverity = z.enum(['INFO', 'WARNING', 'CRITICAL']);
export type AlertSeverity = z.infer<typeof AlertSeverity>;

export const AlertStatus = z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']);
export type AlertStatus = z.infer<typeof AlertStatus>;
