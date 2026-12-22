import type { Prisma } from '@fyp/db';
import {
  availableActions,
  type AssetDetail,
  type AssetSnapshot,
  type AssetSummary,
  type CustodyEventView,
} from '@fyp/shared';

const business = { select: { id: true, code: true, name: true } } as const;
const location = { select: { id: true, path: true, name: true } } as const;

export const assetSummaryInclude = {
  assetType: { select: { code: true, name: true } },
  ownerBusiness: business,
  homeLocation: location,
  state: {
    include: {
      holderPerson: { select: { id: true, displayName: true } },
      usingBusiness: business,
      site: { select: { id: true, code: true, name: true, type: true } },
      location,
    },
  },
} satisfies Prisma.AssetInclude;

export const assetDetailInclude = {
  ...assetSummaryInclude,
  tags: {
    select: { id: true, uid: true, kind: true, active: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.AssetInclude;

type AssetWithSummary = Prisma.AssetGetPayload<{ include: typeof assetSummaryInclude }>;
type AssetWithDetail = Prisma.AssetGetPayload<{ include: typeof assetDetailInclude }>;

export function toSnapshot(asset: AssetWithSummary): AssetSnapshot {
  const s = asset.state;
  return {
    status: s?.status ?? 'AVAILABLE',
    ownerBusinessId: asset.ownerBusinessId,
    holderPersonId: s?.holderPersonId ?? null,
    usingBusinessId: s?.usingBusinessId ?? null,
    siteId: s?.siteId ?? null,
    locationId: s?.locationId ?? null,
    kitId: s?.kitId ?? null,
    dueBackAt: s?.dueBackAt ?? null,
  };
}

export function toAssetSummary(asset: AssetWithSummary, now = new Date()): AssetSummary {
  const s = asset.state;
  return {
    id: asset.id,
    equipmentCode: asset.equipmentCode,
    name: asset.name,
    description: asset.description,
    colour: asset.colour,
    assetType: asset.assetType,
    owner: asset.ownerBusiness,
    status: s?.status ?? 'AVAILABLE',
    holder: s?.holderPerson ? { id: s.holderPerson.id, name: s.holderPerson.displayName } : null,
    usingBusiness: s?.usingBusiness ?? null,
    site: s?.site ?? null,
    location: s?.location ?? null,
    homeLocation: asset.homeLocation,
    dueBackAt: s?.dueBackAt?.toISOString() ?? null,
    overdue: Boolean(s?.status === 'IN_USE' && s.dueBackAt && s.dueBackAt < now),
    kitId: s?.kitId ?? null,
  };
}

export function toAssetDetail(asset: AssetWithDetail, now = new Date()): AssetDetail {
  return {
    ...toAssetSummary(asset, now),
    serialNumber: asset.serialNumber,
    tags: asset.tags,
    availableActions: availableActions(toSnapshot(asset)),
  };
}

const ref = { select: { id: true, name: true } } as const;

export const eventViewInclude = {
  fromPerson: { select: { id: true, displayName: true } },
  toPerson: { select: { id: true, displayName: true } },
  fromSite: ref,
  toSite: ref,
  fromLocation: location,
  toLocation: location,
  forBusiness: business,
  reader: ref,
} satisfies Prisma.CustodyEventInclude;

type EventWithView = Prisma.CustodyEventGetPayload<{ include: typeof eventViewInclude }>;

const person = (p: { id: string; displayName: string } | null) =>
  p ? { id: p.id, name: p.displayName } : null;

export function toEventView(e: EventWithView): CustodyEventView {
  return {
    id: e.id,
    type: e.type,
    occurredAt: e.occurredAt.toISOString(),
    recordedAt: e.recordedAt.toISOString(),
    source: e.source,
    fromPerson: person(e.fromPerson),
    toPerson: person(e.toPerson),
    fromSite: e.fromSite,
    toSite: e.toSite,
    fromLocation: e.fromLocation,
    toLocation: e.toLocation,
    forBusiness: e.forBusiness,
    reader: e.reader,
    dueBackAt: e.dueBackAt?.toISOString() ?? null,
    note: e.note,
  };
}
