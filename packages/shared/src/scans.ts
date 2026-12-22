import { z } from 'zod';
import { TapResponse } from './custody/api';

/**
 * POST /v1/scans — a raw UID from a reader that can't tell cards from tags.
 * The agent keeps the card session and sends it along; the server stays stateless.
 */
export const ScanRequest = z.object({
  uid: z.string().trim().min(4).max(64).toUpperCase(),
  sessionCardUid: z.string().trim().min(4).max(64).toUpperCase().optional(),
  scannedAt: z.iso.datetime().optional(),
  idempotencyKey: z.string().min(8).max(128),
});
export type ScanRequest = z.infer<typeof ScanRequest>;

export const ScanResponse = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('CARD'), personName: z.string(), message: z.string() }),
  TapResponse.extend({ kind: z.literal('TAG') }),
  z.object({ kind: z.literal('UNKNOWN'), message: z.string() }),
]);
export type ScanResponse = z.infer<typeof ScanResponse>;
