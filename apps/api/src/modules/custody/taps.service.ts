import type { Db } from '@fyp/db';
import { decideTap, type AssetCommand, type TapRequest, type TapResponse } from '@fyp/shared';
import { HttpError } from '../../plugins/errors';
import type { ReaderContext } from '../../types';
import { assetSummaryInclude, toSnapshot } from '../assets/assets.mapper';
import { executeAssetCommand } from './custody.service';

const HOUR = 3_600_000;

const OUTCOME_BY_EVENT: Record<string, TapResponse['outcome']> = {
  CHECK_OUT: 'CHECKED_OUT',
  CHECK_IN: 'CHECKED_IN',
  TRANSFER: 'TRANSFERRED',
};

const STATUS_TEXT: Record<string, string> = {
  AVAILABLE: 'in store',
  IN_USE: 'in use',
  FAULTY: 'faulty',
  IN_REPAIR: 'in repair',
  RETIRED: 'retired',
};

/** Handles a card-then-tag tap from a reader (HANDOFF.md §7.1). */
export async function handleTap(
  db: Db,
  reader: ReaderContext,
  tap: TapRequest,
  defaultDueHours: number,
): Promise<TapResponse> {
  const tappedAt = tap.tappedAt ? new Date(tap.tappedAt) : new Date();
  await db.reader.update({ where: { id: reader.id }, data: { lastSeenAt: new Date() } });

  const tag = await db.tag.findUnique({
    where: { orgId_uid: { orgId: reader.orgId, uid: tap.tagUid } },
    include: { asset: { include: assetSummaryInclude } },
  });
  if (!tag || !tag.active) {
    return { outcome: 'UNKNOWN_TAG', message: 'This tag is not registered.', replayed: false };
  }
  const asset = tag.asset;
  const label = `${asset.equipmentCode} ${asset.name}`;

  if (!tap.cardUid) {
    const holder = asset.state?.holderPerson?.displayName;
    const status = STATUS_TEXT[asset.state?.status ?? 'AVAILABLE'];
    return {
      outcome: 'INFO',
      message: holder ? `${label}: ${status}, held by ${holder}.` : `${label}: ${status}.`,
      assetId: asset.id,
      replayed: false,
    };
  }

  const card = await db.credential.findUnique({
    where: { orgId_uid: { orgId: reader.orgId, uid: tap.cardUid } },
    include: { person: true },
  });
  if (!card || !card.active || !card.person.active) {
    return { outcome: 'UNKNOWN_CARD', message: 'This card is not registered.', replayed: false };
  }
  const person = card.person;

  // A retried tap: report what the first one did, without deciding again.
  const earlier = await db.custodyEvent.findUnique({
    where: { idempotencyKey: tap.idempotencyKey },
  });
  if (earlier) {
    if (earlier.assetId !== asset.id) {
      throw new HttpError(
        409,
        'IDEMPOTENCY_KEY_REUSED',
        'This tap id was used for a different asset.',
      );
    }
    return {
      outcome: OUTCOME_BY_EVENT[earlier.type] ?? 'INFO',
      message: `Already recorded: ${label}.`,
      assetId: asset.id,
      eventId: earlier.id,
      replayed: true,
    };
  }

  const snapshot = toSnapshot(asset);
  const decision = decideTap(snapshot, person.id);
  if (decision.kind === 'REJECT') {
    return { outcome: 'REJECTED', message: decision.reason, assetId: asset.id, replayed: false };
  }

  let command: AssetCommand;
  let message: string;
  switch (decision.kind) {
    case 'CHECK_OUT': {
      const dueBackAt = new Date(tappedAt.getTime() + defaultDueHours * HOUR);
      command = {
        action: 'CHECK_OUT',
        toPersonId: person.id,
        forBusinessId: person.homeBusinessId ?? asset.ownerBusinessId,
        dueBackAt,
        toSiteId: reader.siteId,
      };
      message = `${label} checked out to ${person.displayName}.`;
      break;
    }
    case 'CHECK_IN': {
      // Back to its home bay when returned at the home site; otherwise to the reader's spot.
      const homeSiteMatches =
        asset.homeLocationId !== null &&
        (await db.storageLocation.count({
          where: { id: asset.homeLocationId, siteId: reader.siteId },
        })) > 0;
      command = {
        action: 'CHECK_IN',
        to: {
          siteId: reader.siteId,
          locationId: homeSiteMatches ? asset.homeLocationId : reader.locationId,
        },
      };
      message = `${label} checked in by ${person.displayName}.`;
      break;
    }
    case 'TRANSFER':
      command = {
        action: 'TRANSFER',
        toPersonId: person.id,
        forBusinessId: person.homeBusinessId ?? snapshot.usingBusinessId,
        toSiteId: reader.siteId,
      };
      message = `${label} handed over to ${person.displayName}.`;
      break;
  }

  const { event, replayed } = await executeAssetCommand(db, {
    orgId: reader.orgId,
    assetId: asset.id,
    command,
    source: 'NFC_READER',
    occurredAt: tappedAt,
    readerId: reader.id,
    idempotencyKey: tap.idempotencyKey,
  });

  return {
    outcome: OUTCOME_BY_EVENT[event.type] ?? 'INFO',
    message: replayed ? `Already recorded: ${label}.` : message,
    assetId: asset.id,
    eventId: event.id,
    replayed,
  };
}
