import { ASSETS, PEOPLE, cardUid, equipmentCode, tagUid } from '@fyp/db/seed-data';

/**
 * Seeded card and tag UIDs by friendly name, so the simulator can say `card van1` or `tag HRE001`
 * (equipment code without the STTPS prefix).
 */
export const CARD_ALIASES: ReadonlyMap<string, string> = new Map(
  PEOPLE.map((p, i) => [p.key.toLowerCase(), cardUid(i + 1)]),
);

export const TAG_ALIASES: ReadonlyMap<string, string> = new Map(
  ASSETS.map((a, i) => [equipmentCode(a.type, a.seq).replace(/^STTPS/, ''), tagUid(i + 1)]),
);
