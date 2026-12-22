import {
  RowResult,
  cell,
  joinList,
  loadCodes,
  parseUidList,
  uidOwners,
  type EntityTransfer,
  type Tx,
} from './plan';

const CODE = /^[A-Z0-9][A-Z0-9_-]{1,39}$/;

interface AssetOp {
  existingId: string | null;
  code: string;
  data: {
    name?: string;
    description?: string | null;
    assetTypeId?: string;
    ownerBusinessId?: string;
    serialNumber?: string | null;
    colour?: string | null;
    homeLocationId?: string | null;
  };
  /** Exact set of active NFC tags, or undefined to leave tags alone. */
  tags?: string[];
  home: { id: string; siteId: string } | null;
}

const blankToNull = (v: string | undefined) => (v === undefined ? undefined : v || null);

export const assetTransfer: EntityTransfer = {
  numeric: [],

  async exportRows(db, orgId) {
    const [assets, codes] = await Promise.all([
      db.asset.findMany({
        where: { orgId },
        include: {
          assetType: { select: { code: true } },
          tags: { where: { active: true, kind: 'NFC' }, select: { uid: true } },
        },
        orderBy: { equipmentCode: 'asc' },
      }),
      loadCodes(db, orgId),
    ]);
    return assets.map((a) => [
      a.equipmentCode,
      a.name,
      a.description ?? '',
      a.assetType.code,
      codes.businessCode.get(a.ownerBusinessId) ?? '',
      a.serialNumber ?? '',
      a.colour ?? '',
      a.homeLocationId ? (codes.locationLabel.get(a.homeLocationId) ?? '') : '',
      joinList(a.tags.map((t) => t.uid)),
    ]);
  },

  async plan(db, orgId, records, present) {
    const [existing, types, codes] = await Promise.all([
      db.asset.findMany({
        where: { orgId },
        include: { tags: { select: { id: true, uid: true, active: true, kind: true } } },
      }),
      db.assetType.findMany({ where: { orgId }, select: { id: true, code: true } }),
      loadCodes(db, orgId),
    ]);
    const byCode = new Map(existing.map((a) => [a.equipmentCode.toUpperCase(), a]));
    const typeByCode = new Map(types.map((t) => [t.code.toUpperCase(), t.id]));
    const typeCode = new Map(types.map((t) => [t.id, t.code]));

    const rows: RowResult[] = [];
    const ops: AssetOp[] = [];
    const seen = new Map<string, number>();
    const claimed = new Map<string, string>(); // uid → code that lists it in this file
    // Every UID in the file, looked up once; bad ones are reported per row below.
    const listed = records.flatMap((rec) => {
      const text = cell(rec, present, 'tags');
      return text ? parseUidList(new RowResult(rec.line, '', false), 'tags', text) : [];
    });
    const owners = await uidOwners(db, orgId, listed);

    records.forEach((rec) => {
      const code = (rec.values.code ?? '').toUpperCase();
      const ex = byCode.get(code);
      const row = new RowResult(rec.line, code || '(blank)', !ex);
      rows.push(row);
      if (!code) return row.error('code is required: every asset needs its equipment code.');
      if (!CODE.test(code)) return row.error(`code "${code}" may use only A–Z, 0–9, - and _.`);
      if (seen.has(code)) return row.error(`code ${code} is also on row ${seen.get(code)}.`);
      seen.set(code, rec.line);

      const name = cell(rec, present, 'name');
      const typeText = cell(rec, present, 'type')?.toUpperCase();
      const ownerText = cell(rec, present, 'owner')?.toUpperCase();
      const homeText = cell(rec, present, 'home_bay');
      if (!ex) {
        if (!name) row.error('name is required for a new asset.');
        if (!typeText) row.error('type is required for a new asset.');
        if (!ownerText) row.error('owner is required for a new asset.');
      } else if (name === '') row.error('name cannot be blank.');

      const assetTypeId = typeText ? typeByCode.get(typeText) : undefined;
      if (typeText && !assetTypeId) row.error(`type "${typeText}" is not a known asset type.`);
      if (typeText === '' && ex) row.error('type cannot be blank.');
      const ownerBusinessId = ownerText ? codes.businessByCode.get(ownerText) : undefined;
      if (ownerText && !ownerBusinessId) row.error(`owner "${ownerText}" is not a business code.`);
      if (ownerText === '' && ex) row.error('owner cannot be blank.');
      const home = homeText ? codes.locationByLabel.get(homeText.toUpperCase()) : undefined;
      if (homeText && !home) {
        row.error(
          `home_bay "${homeText}" is not a location (write SITE:path, e.g. CENTRAL:R1/S05/B2).`,
        );
      }

      // Tags: blank leaves them alone; a list sets the exact active set.
      let tags: string[] | undefined;
      const tagText = cell(rec, present, 'tags');
      if (tagText) {
        tags = parseUidList(row, 'tags', tagText);
        for (const uid of tags) {
          const tag = owners.tag.get(uid);
          const card = owners.card.get(uid);
          if (card) row.error(`tag ${uid} is ${card.person.displayName}'s staff card.`);
          else if (tag && tag.assetId !== ex?.id) {
            row.error(`tag ${uid} belongs to ${tag.asset.equipmentCode}.`);
          }
          const other = claimed.get(uid);
          if (other && other !== code) row.error(`tag ${uid} is also listed for ${other}.`);
          claimed.set(uid, code);
        }
      }

      if (ex) {
        row.diff('name', ex.name, name);
        row.diff('description', ex.description ?? '', cell(rec, present, 'description'));
        row.diff('type', typeCode.get(ex.assetTypeId) ?? '', assetTypeId ? typeText : undefined);
        row.diff(
          'owner',
          codes.businessCode.get(ex.ownerBusinessId) ?? '',
          ownerBusinessId ? codes.businessCode.get(ownerBusinessId) : undefined,
        );
        row.diff('serial', ex.serialNumber ?? '', cell(rec, present, 'serial'));
        row.diff('colour', ex.colour ?? '', cell(rec, present, 'colour'));
        row.diff(
          'home_bay',
          ex.homeLocationId ? (codes.locationLabel.get(ex.homeLocationId) ?? '') : '',
          homeText === undefined ? undefined : home ? codes.locationLabel.get(home.id) : '',
        );
        if (tags) {
          const active = ex.tags.filter((t) => t.active && t.kind === 'NFC').map((t) => t.uid);
          row.diff('tags', joinList(active), joinList(tags));
        }
      }

      ops.push({
        existingId: ex?.id ?? null,
        code,
        data: {
          name: name || undefined,
          description: blankToNull(cell(rec, present, 'description')),
          assetTypeId,
          ownerBusinessId,
          serialNumber: blankToNull(cell(rec, present, 'serial')),
          colour: blankToNull(cell(rec, present, 'colour')),
          homeLocationId: homeText === undefined ? undefined : (home?.id ?? null),
        },
        tags,
        home: home ? { id: home.id, siteId: home.siteId } : null,
      });
    });

    const results = rows.map((r) => r.toResult());
    const changed = new Set(
      results.filter((r) => r.action === 'create' || r.action === 'update').map((r) => r.key),
    );

    return {
      rows: results,
      async apply(tx, ctx) {
        for (const op of ops.filter((o) => changed.has(o.code))) {
          const assetId = op.existingId
            ? (await tx.asset.update({ where: { id: op.existingId }, data: op.data })).id
            : await registerAsset(tx, ctx, op);
          if (op.tags) await setTags(tx, ctx.orgId, assetId, op.tags);
        }
      },
    };
  },
};

/** A new asset starts in store at its home bay (or nowhere yet), with a registration event. */
async function registerAsset(tx: Tx, ctx: { orgId: string; actorUserId: string }, op: AssetOp) {
  const asset = await tx.asset.create({
    data: {
      orgId: ctx.orgId,
      equipmentCode: op.code,
      name: op.data.name!,
      description: op.data.description ?? null,
      assetTypeId: op.data.assetTypeId!,
      ownerBusinessId: op.data.ownerBusinessId!,
      serialNumber: op.data.serialNumber ?? null,
      colour: op.data.colour ?? null,
      homeLocationId: op.home?.id ?? null,
    },
  });
  const event = await tx.custodyEvent.create({
    data: {
      orgId: ctx.orgId,
      type: 'MOVE_LOCATION',
      occurredAt: new Date(),
      assetId: asset.id,
      toSiteId: op.home?.siteId ?? null,
      toLocationId: op.home?.id ?? null,
      source: 'IMPORT',
      actorUserId: ctx.actorUserId,
      note: 'Registered by import',
    },
  });
  await tx.assetState.create({
    data: {
      assetId: asset.id,
      status: 'AVAILABLE',
      siteId: op.home?.siteId ?? null,
      locationId: op.home?.id ?? null,
      lastEventId: event.id,
    },
  });
  return asset.id;
}

async function setTags(tx: Tx, orgId: string, assetId: string, wanted: string[]) {
  const tags = await tx.tag.findMany({ where: { assetId, kind: 'NFC' } });
  for (const t of tags) {
    const keep = wanted.includes(t.uid);
    if (keep && !t.active) {
      await tx.tag.update({ where: { id: t.id }, data: { active: true, retiredAt: null } });
    } else if (!keep && t.active) {
      await tx.tag.update({ where: { id: t.id }, data: { active: false, retiredAt: new Date() } });
    }
  }
  const known = new Set(tags.map((t) => t.uid));
  const fresh = wanted.filter((uid) => !known.has(uid));
  if (fresh.length) {
    await tx.tag.createMany({
      data: fresh.map((uid) => ({ orgId, assetId, uid, kind: 'NFC' as const })),
    });
  }
}
