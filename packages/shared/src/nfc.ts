import { z } from 'zod';

/**
 * Readers report a UID in different spellings: the ACR122U as plain hex, Web NFC as
 * colon-separated lower case ("04:a2:3b:1c:5d:80:00"). Every UID is stored as plain upper hex.
 */
export function normaliseUid(raw: string): string {
  return raw
    .trim()
    .replace(/[\s:-]/g, '')
    .toUpperCase();
}

/** A card or tag UID: 4, 7 or 10 bytes for ISO 14443, so 8–20 hex digits. */
export const NfcUid = z
  .string()
  .transform(normaliseUid)
  .pipe(z.string().regex(/^[0-9A-F]{8,20}$/, 'A UID is 8–20 hex digits.'));

/**
 * POST /v1/taps/mobile — a signed-in user taps a tag with their phone (Web NFC).
 * It counts as their own card at a reader on the chosen site: the phone stands in for the rack.
 */
export const MobileTapRequest = z.object({
  tagUid: NfcUid,
  siteId: z.uuid(),
  tappedAt: z.iso.datetime().optional(),
  idempotencyKey: z.string().min(8).max(128),
});
export type MobileTapRequest = z.infer<typeof MobileTapRequest>;

/** POST /v1/assets/:id/tags — stick a new NFC tag on an asset. */
export const AddTagRequest = z.object({ uid: NfcUid });
export type AddTagRequest = z.infer<typeof AddTagRequest>;
