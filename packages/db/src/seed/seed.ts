import type { Prisma, PrismaClient } from '../generated/prisma/client';
import { hashPassword } from '../password';
import { hashReaderKey } from '../reader-key';
import {
  ASSETS,
  DEV_READER_KEY,
  DEV_USER_PASSWORD,
  ASSET_TYPES,
  BUSINESSES,
  KITS,
  ORG,
  PEOPLE,
  SHELVES,
  SITES,
  STOCK_ITEMS,
  SUPPLIERS,
  USERS,
  cardUid,
  equipmentCode,
  tagUid,
} from './data';

type Tx = Prisma.TransactionClient;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Empties every application table. TRUNCATE is used because custody_events rejects DELETE. */
export async function resetDatabase(db: PrismaClient | Tx): Promise<void> {
  const rows = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const tables = rows.map((r) => `"public"."${r.tablename.replaceAll('"', '""')}"`).join(', ');
  await db.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

export interface SeedSummary {
  orgId: string;
  businesses: number;
  sites: number;
  locations: number;
  people: number;
  assets: number;
  stockItems: number;
  users: number;
  events: number;
}

/**
 * Loads the STTPS reference scenario. Every asset state and stock level is built from
 * custody events, so the seed obeys the same rules as the running system.
 */
export async function seedDatabase(db: PrismaClient, now = new Date()): Promise<SeedSummary> {
  return db.$transaction(
    async (tx) => {
      await resetDatabase(tx);
      return seedInto(tx, now);
    },
    { timeout: 60_000 },
  );
}

async function seedInto(tx: Tx, now: Date): Promise<SeedSummary> {
  const at = (msAgo: number) => new Date(now.getTime() - msAgo);
  let events = 0;

  const org = await tx.organisation.create({ data: { slug: ORG.slug, name: ORG.name } });
  const orgId = org.id;

  const businessId = new Map<string, string>();
  for (const b of BUSINESSES) {
    const row = await tx.business.create({ data: { orgId, ...b } });
    businessId.set(b.code, row.id);
  }
  const biz = (code: string) => must(businessId.get(code), `business ${code}`);

  const siteId = new Map<string, string>();
  for (const s of SITES) {
    const row = await tx.site.create({
      data: {
        orgId,
        code: s.code,
        name: s.name,
        type: s.type,
        address: s.address,
        operatingBusinessId: s.operator ? biz(s.operator) : null,
      },
    });
    siteId.set(s.code, row.id);
  }
  const site = (code: string) => must(siteId.get(code), `site ${code}`);
  const centralId = site('CENTRAL');

  // Rack R1 → shelves → one bay per item on that shelf.
  const locationId = new Map<string, string>();
  const rack = await tx.storageLocation.create({
    data: { siteId: centralId, kind: 'RACK', code: 'R1', name: 'Main rack', path: 'R1' },
  });
  locationId.set('R1', rack.id);
  for (const [i, shelf] of SHELVES.entries()) {
    const shelfPath = `R1/${shelf.code}`;
    const shelfRow = await tx.storageLocation.create({
      data: {
        siteId: centralId,
        parentId: rack.id,
        kind: 'SHELF',
        code: shelf.code,
        name: shelf.title,
        description: shelf.description,
        path: shelfPath,
        sortOrder: SHELVES.length - i,
      },
    });
    locationId.set(shelfPath, shelfRow.id);
    const bayCount = Math.max(
      ...[...ASSETS, ...STOCK_ITEMS].filter((x) => x.shelf === shelf.code).map((x) => x.bay),
    );
    for (let n = 1; n <= bayCount; n++) {
      const code = `${shelf.bayPrefix}${n}`;
      const bay = await tx.storageLocation.create({
        data: {
          siteId: centralId,
          parentId: shelfRow.id,
          kind: 'BAY',
          code,
          name: `Bay ${code}`,
          path: `${shelfPath}/${code}`,
          sortOrder: n,
        },
      });
      locationId.set(`${shelfPath}/${code}`, bay.id);
    }
  }
  const bayOf = (shelfCode: string, n: number) => {
    const shelf = must(
      SHELVES.find((s) => s.code === shelfCode),
      `shelf ${shelfCode}`,
    );
    return must(locationId.get(`R1/${shelfCode}/${shelf.bayPrefix}${n}`), `bay ${shelfCode}/${n}`);
  };

  await tx.reader.create({
    data: {
      orgId,
      siteId: centralId,
      locationId: rack.id,
      name: 'Central rack reader',
      apiKeyHash: hashReaderKey(DEV_READER_KEY),
    },
  });

  const personId = new Map<string, string>();
  for (const [i, p] of PEOPLE.entries()) {
    const row = await tx.person.create({
      data: {
        orgId,
        displayName: p.name,
        jobTitle: p.title,
        homeBusinessId: p.home ? biz(p.home) : null,
        credentials: { create: { orgId, uid: cardUid(i + 1) } },
      },
    });
    personId.set(p.key, row.id);
  }
  const person = (key: string) => must(personId.get(key), `person ${key}`);
  const homeBusinessOf = (key: string) => PEOPLE.find((p) => p.key === key)?.home ?? null;

  const typeId = new Map<string, string>();
  const planId = new Map<string, string>();
  for (const t of ASSET_TYPES) {
    const row = await tx.assetType.create({ data: { orgId, code: t.code, name: t.name } });
    typeId.set(t.code, row.id);
    const plan = await tx.maintenancePlan.create({
      data: { orgId, name: `${t.name} service`, assetTypeId: row.id, intervalDays: t.serviceDays },
    });
    planId.set(t.code, plan.id);
  }

  for (const k of KITS) {
    await tx.kit.create({
      data: {
        orgId,
        name: k.name,
        colour: k.colour,
        leadPersonId: person(k.lead),
        forBusinessId: biz(k.forBusiness),
      },
    });
  }

  for (const [i, a] of ASSETS.entries()) {
    const home = bayOf(a.shelf, a.bay);
    const asset = await tx.asset.create({
      data: {
        orgId,
        equipmentCode: equipmentCode(a.type, a.seq),
        name: a.name,
        description: a.description,
        serialNumber: `SN-${a.type}-${String(a.seq).padStart(4, '0')}`,
        colour: a.colour,
        assetTypeId: must(typeId.get(a.type), `type ${a.type}`),
        ownerBusinessId: biz(a.owner),
        homeLocationId: home,
        tags: { create: { orgId, uid: tagUid(i + 1) } },
      },
    });

    let last = await tx.custodyEvent.create({
      data: {
        orgId,
        type: 'MOVE_LOCATION',
        occurredAt: at(90 * DAY),
        assetId: asset.id,
        toSiteId: centralId,
        toLocationId: home,
        source: 'IMPORT',
        note: 'Initial registration',
      },
    });
    events++;
    let state: Prisma.AssetStateUncheckedCreateInput = {
      assetId: asset.id,
      status: 'AVAILABLE',
      siteId: centralId,
      locationId: home,
      lastEventId: last.id,
    };

    await tx.maintenanceRecord.create({
      data: {
        assetId: asset.id,
        planId: planId.get(a.type),
        status: 'DONE',
        performedAt: at(a.lastServicedDaysAgo * DAY),
        performedById: person('store'),
        notes: 'Routine service',
      },
    });

    const sc = a.scenario;
    if (sc.kind !== 'in_store') {
      const forBusiness = sc.kind === 'lent' ? sc.forBusiness : (homeBusinessOf(sc.to) ?? a.owner);
      const dueBackAt = at(-sc.dueInHours * HOUR);
      last = await tx.custodyEvent.create({
        data: {
          orgId,
          type: sc.kind === 'lent' ? 'LEND' : 'CHECK_OUT',
          occurredAt: at(sc.outHoursAgo * HOUR),
          assetId: asset.id,
          toPersonId: person(sc.to),
          fromSiteId: centralId,
          fromLocationId: home,
          toSiteId: site(sc.site),
          forBusinessId: biz(forBusiness),
          dueBackAt,
          source: 'NFC_READER',
        },
      });
      events++;
      state = {
        assetId: asset.id,
        status: 'IN_USE',
        holderPersonId: person(sc.to),
        usingBusinessId: biz(forBusiness),
        siteId: site(sc.site),
        locationId: null,
        dueBackAt,
        lastEventId: last.id,
      };
    }
    await tx.assetState.create({ data: state });
  }

  for (const s of STOCK_ITEMS) {
    const bay = bayOf(s.shelf, s.bay);
    const item = await tx.stockItem.create({
      data: {
        orgId,
        sku: s.sku,
        barcode: `BC-${s.sku}`,
        name: s.name,
        description: s.description,
        unit: s.unit,
        ownerBusinessId: s.owner ? biz(s.owner) : null,
        reorderLevel: s.reorderLevel,
        maxQty: s.maxQty,
        colour: s.colour,
      },
    });
    await tx.custodyEvent.create({
      data: {
        orgId,
        type: 'STOCK_RECEIVE',
        occurredAt: at(14 * DAY),
        stockItemId: item.id,
        qty: s.qty,
        toSiteId: centralId,
        toLocationId: bay,
        source: 'IMPORT',
        note: 'Opening stock',
      },
    });
    events++;
    await tx.stockLevel.create({ data: { stockItemId: item.id, locationId: bay, qty: s.qty } });
  }

  for (const s of SUPPLIERS) {
    await tx.supplier.create({ data: { orgId, ...s } });
  }

  const passwordHash = await seedPasswordHash();
  for (const u of USERS) {
    await tx.user.create({
      data: {
        orgId,
        email: u.email,
        role: u.role,
        passwordHash,
        personId: u.person ? person(u.person) : null,
      },
    });
  }

  return {
    orgId,
    businesses: BUSINESSES.length,
    sites: SITES.length,
    locations: locationId.size,
    people: PEOPLE.length,
    assets: ASSETS.length,
    stockItems: STOCK_ITEMS.length,
    users: USERS.length,
    events,
  };
}

let cachedHash: { password: string; hash: Promise<string> } | undefined;

/** One hash per process: hashing is deliberately slow and tests reseed often. */
function seedPasswordHash(): Promise<string> {
  const password = process.env.SEED_USER_PASSWORD || DEV_USER_PASSWORD;
  if (cachedHash?.password !== password) cachedHash = { password, hash: hashPassword(password) };
  return cachedHash.hash;
}

function must<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error(`Seed data refers to unknown ${what}`);
  return value;
}
