import { Prisma, type CustodyEvent, type Db, type EventSource } from '@fyp/db';
import {
  REALTIME_CHANNEL,
  applyCommand,
  type AssetCommand,
  type RealtimeMessage,
} from '@fyp/shared';
import { HttpError, notFound } from '../../plugins/errors';
import { assetSummaryInclude, toSnapshot } from '../assets/assets.mapper';

export interface ExecuteInput {
  orgId: string;
  assetId: string;
  command: AssetCommand;
  source: EventSource;
  occurredAt?: Date;
  note?: string | null;
  readerId?: string | null;
  actorUserId?: string | null;
  /** The signed-in user's person, recorded as the reporter of a fault. */
  actorPersonId?: string | null;
  idempotencyKey?: string | null;
}

export interface ExecuteResult {
  event: CustodyEvent;
  replayed: boolean;
}

/**
 * The single code path for changing an asset's custody (HANDOFF.md §8). It locks the asset's
 * state row, runs the pure state machine, then appends the event and updates the projection in
 * one transaction. A repeated idempotency key returns the original event instead of acting twice.
 */
export async function executeAssetCommand(db: Db, input: ExecuteInput): Promise<ExecuteResult> {
  if (input.idempotencyKey) {
    const existing = await findReplay(db, input);
    if (existing) return { event: existing, replayed: true };
  }

  try {
    const event = await db.$transaction((tx) => applyAssetCommandInTx(tx, input));
    return { event, replayed: false };
  } catch (err) {
    // A concurrent request with the same idempotency key won the race: return its event.
    if (
      input.idempotencyKey &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      const existing = await findReplay(db, input);
      if (existing) return { event: existing, replayed: true };
    }
    throw err;
  }
}

/**
 * The body of executeAssetCommand, for callers that already hold a transaction (a kit moves
 * several assets atomically). Throws HttpError 409 if the state machine rejects the command.
 */
export async function applyAssetCommandInTx(
  tx: Prisma.TransactionClient,
  input: ExecuteInput,
): Promise<CustodyEvent> {
  // Serialise concurrent commands on the same asset (e.g. two taps at once).
  await tx.$queryRaw`SELECT "assetId" FROM asset_states WHERE "assetId" = ${input.assetId}::uuid FOR UPDATE`;

  const asset = await tx.asset.findFirst({
    where: { id: input.assetId, orgId: input.orgId },
    include: assetSummaryInclude,
  });
  if (!asset) throw notFound('Asset');

  const result = applyCommand(toSnapshot(asset), input.command);
  if (!result.ok) throw new HttpError(409, result.code, result.message);
  const { next, event: fields } = result;

  const event = await tx.custodyEvent.create({
    data: {
      orgId: input.orgId,
      assetId: asset.id,
      type: fields.type,
      occurredAt: input.occurredAt ?? new Date(),
      fromPersonId: fields.fromPersonId,
      toPersonId: fields.toPersonId,
      fromSiteId: fields.fromSiteId,
      toSiteId: fields.toSiteId,
      fromLocationId: fields.fromLocationId,
      toLocationId: fields.toLocationId,
      forBusinessId: fields.forBusinessId,
      kitId: next.kitId ?? asset.state?.kitId ?? null,
      dueBackAt: fields.dueBackAt,
      note: input.note ?? null,
      source: input.source,
      readerId: input.readerId ?? null,
      actorUserId: input.actorUserId ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
    },
  });

  const state = {
    status: next.status,
    holderPersonId: next.holderPersonId,
    usingBusinessId: next.usingBusinessId,
    siteId: next.siteId,
    locationId: next.locationId,
    kitId: next.kitId,
    dueBackAt: next.dueBackAt,
    lastEventId: event.id,
  };
  await tx.assetState.upsert({
    where: { assetId: asset.id },
    create: { assetId: asset.id, ...state },
    update: state,
  });

  // A fault report is opened by FAULT_REPORTED and closed once the asset is repaired or retired.
  if (fields.type === 'FAULT_REPORTED') {
    await tx.faultReport.create({
      data: {
        assetId: asset.id,
        note: input.note?.trim() || 'No details given.',
        reportedById: input.actorPersonId ?? null,
        reportedAt: event.occurredAt,
      },
    });
  } else if (fields.type === 'REPAIRED' || fields.type === 'RETIRED') {
    await tx.faultReport.updateMany({
      where: { assetId: asset.id, resolvedAt: null },
      data: { resolvedAt: event.occurredAt, resolutionNote: input.note ?? null },
    });
  }

  await notify(tx, {
    type: 'asset.changed',
    orgId: input.orgId,
    assetId: asset.id,
    eventId: event.id,
    eventType: event.type,
    at: new Date().toISOString(),
  });
  return event;
}

/** Sends a realtime message; Postgres delivers it only if the surrounding transaction commits. */
export async function notify(tx: Prisma.TransactionClient, message: RealtimeMessage) {
  await tx.$executeRaw`SELECT pg_notify(${REALTIME_CHANNEL}, ${JSON.stringify(message)})`;
}

async function findReplay(db: Db, input: ExecuteInput): Promise<CustodyEvent | null> {
  const existing = await db.custodyEvent.findUnique({
    where: { idempotencyKey: input.idempotencyKey! },
  });
  if (existing && (existing.orgId !== input.orgId || existing.assetId !== input.assetId)) {
    throw new HttpError(
      409,
      'IDEMPOTENCY_KEY_REUSED',
      'This idempotency key was used for a different asset.',
    );
  }
  return existing;
}
