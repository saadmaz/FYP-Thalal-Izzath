import type { Db } from '@fyp/db';
import {
  decideTap,
  type AssetCommand,
  type MobileTapRequest,
  type TapRequest,
  type TapResponse,
} from '@fyp/shared';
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

/** Where a tap happened and who records it: a fixed reader, or a signed-in phone. */
interface TapContext {
  orgId: string;
  siteId: string;
  locationId: string | null;
  readerId: string | null;
  actorUserId: string | null;
  source: 'NFC_READER' | 'MOBILE_WEB_NFC';
}

type TaggedAsset = NonNullable<Awaited<ReturnType<typeof findTag>>>['asset'];

function findTag(db: Db, orgId: string, uid: string) {
  return db.tag.findUnique({
    where: { orgId_uid: { orgId, uid } },
    include: { asset: { include: assetSummaryInclude } },
  });
}

const assetLabel = (asset: TaggedAsset) => `${asset.equipmentCode} ${asset.name}`;

/** Handles a card-then-tag tap from a reader (HANDOFF.md §7.1). */
export async function handleTap(
  db: Db,
  reader: ReaderContext,
  tap: TapRequest,
  defaultDueHours: number,
): Promise<TapResponse> {
  await db.reader.update({ where: { id: reader.id }, data: { lastSeenAt: new Date() } });

  const tag = await findTag(db, reader.orgId, tap.tagUid);
  if (!tag || !tag.active) {
    return { outcome: 'UNKNOWN_TAG', message: 'This tag is not registered.', replayed: false };
  }
  const asset = tag.asset;

  if (!tap.cardUid) {
    const holder = asset.state?.holderPerson?.displayName;
    const status = STATUS_TEXT[asset.state?.status ?? 'AVAILABLE'];
    const label = assetLabel(asset);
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
  return applyTap(
    db,
    {
      orgId: reader.orgId,
      siteId: reader.siteId,
      locationId: reader.locationId,
      readerId: reader.id,
      actorUserId: null,
      source: 'NFC_READER',
    },
    asset,
    card.person,
    tap,
    defaultDueHours,
  );
}

/**
 * A tap from a signed-in phone: the user's own linked person plays the part of the card, at
 * the site they say they are on. It is decided exactly like a reader tap.
 */
export async function handleMobileTap(
  db: Db,
  user: { id: string; orgId: string; personId: string | null },
  tap: MobileTapRequest,
  defaultDueHours: number,
): Promise<TapResponse> {
  if (!user.personId) {
    throw new HttpError(
      409,
      'NO_LINKED_PERSON',
      'Your login is not linked to a member of staff, so a tap has nobody to record.',
    );
  }
  const [site, person, tag] = await Promise.all([
    db.site.findFirst({ where: { id: tap.siteId, orgId: user.orgId } }),
    db.person.findUniqueOrThrow({ where: { id: user.personId } }),
    findTag(db, user.orgId, tap.tagUid),
  ]);
  if (!site) throw new HttpError(422, 'UNKNOWN_SITE', 'That site does not exist.');
  if (!tag || !tag.active) {
    return { outcome: 'UNKNOWN_TAG', message: 'This tag is not registered.', replayed: false };
  }
  return applyTap(
    db,
    {
      orgId: user.orgId,
      siteId: site.id,
      locationId: null,
      readerId: null,
      actorUserId: user.id,
      source: 'MOBILE_WEB_NFC',
    },
    tag.asset,
    person,
    tap,
    defaultDueHours,
  );
}

async function applyTap(
  db: Db,
  ctx: TapContext,
  asset: TaggedAsset,
  person: { id: string; displayName: string; homeBusinessId: string | null },
  tap: { tappedAt?: string; idempotencyKey: string },
  defaultDueHours: number,
): Promise<TapResponse> {
  const tappedAt = tap.tappedAt ? new Date(tap.tappedAt) : new Date();
  const label = assetLabel(asset);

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
        toSiteId: ctx.siteId,
      };
      message = `${label} checked out to ${person.displayName}.`;
      break;
    }
    case 'CHECK_IN': {
      // Back to its home bay when returned at the home site; otherwise to the reader's spot.
      const homeSiteMatches =
        asset.homeLocationId !== null &&
        (await db.storageLocation.count({
          where: { id: asset.homeLocationId, siteId: ctx.siteId },
        })) > 0;
      command = {
        action: 'CHECK_IN',
        to: {
          siteId: ctx.siteId,
          locationId: homeSiteMatches ? asset.homeLocationId : ctx.locationId,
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
        toSiteId: ctx.siteId,
      };
      message = `${label} handed over to ${person.displayName}.`;
      break;
  }

  const { event, replayed } = await executeAssetCommand(db, {
    orgId: ctx.orgId,
    assetId: asset.id,
    command,
    source: ctx.source,
    occurredAt: tappedAt,
    readerId: ctx.readerId,
    actorUserId: ctx.actorUserId,
    actorPersonId: person.id,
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
