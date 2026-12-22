import { z } from 'zod';

/** Postgres NOTIFY channel carrying RealtimeMessage JSON. */
export const REALTIME_CHANNEL = 'fyp_realtime';

export const RealtimeMessage = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('asset.changed'),
    orgId: z.string(),
    assetId: z.string(),
    eventId: z.string(),
    eventType: z.string(),
    /** When the change was committed (server clock), for tap-to-screen latency. */
    at: z.iso.datetime(),
  }),
  z.object({
    type: z.literal('stock.changed'),
    orgId: z.string(),
    stockItemId: z.string(),
    at: z.iso.datetime(),
  }),
  z.object({
    type: z.literal('kit.changed'),
    orgId: z.string(),
    kitId: z.string(),
    at: z.iso.datetime(),
  }),
  z.object({
    type: z.literal('alert.changed'),
    orgId: z.string(),
    alertId: z.string(),
    at: z.iso.datetime(),
  }),
]);
export type RealtimeMessage = z.infer<typeof RealtimeMessage>;
