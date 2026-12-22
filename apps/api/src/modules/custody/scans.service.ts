import type { Db } from '@fyp/db';
import type { ScanRequest, ScanResponse } from '@fyp/shared';
import type { ReaderContext } from '../../types';
import { handleTap } from './taps.service';

/**
 * A raw UID from a reader. If it's a staff card, the agent should open a session for that person;
 * if it's an asset tag, it's handled as a tap using the agent's current session card (if any).
 */
export async function handleScan(
  db: Db,
  reader: ReaderContext,
  scan: ScanRequest,
  defaultDueHours: number,
): Promise<ScanResponse> {
  const card = await db.credential.findUnique({
    where: { orgId_uid: { orgId: reader.orgId, uid: scan.uid } },
    include: { person: true },
  });
  if (card?.active && card.person.active) {
    await db.reader.update({ where: { id: reader.id }, data: { lastSeenAt: new Date() } });
    return {
      kind: 'CARD',
      personName: card.person.displayName,
      message: `Hello ${card.person.displayName}. Tap items to take or return them.`,
    };
  }

  const isTag = await db.tag.count({
    where: { orgId: reader.orgId, uid: scan.uid, active: true },
  });
  if (!isTag) {
    await db.reader.update({ where: { id: reader.id }, data: { lastSeenAt: new Date() } });
    return { kind: 'UNKNOWN', message: 'This card or tag is not registered.' };
  }

  const result = await handleTap(
    db,
    reader,
    {
      cardUid: scan.sessionCardUid,
      tagUid: scan.uid,
      tappedAt: scan.scannedAt,
      idempotencyKey: scan.idempotencyKey,
    },
    defaultDueHours,
  );
  return { kind: 'TAG', ...result };
}
