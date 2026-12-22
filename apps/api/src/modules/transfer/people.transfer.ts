import { z } from 'zod';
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

const YES = new Set(['yes', 'y', 'true', '1']);
const NO = new Set(['no', 'n', 'false', '0']);

interface PersonOp {
  existingId: string | null;
  data: {
    displayName?: string;
    jobTitle?: string | null;
    homeBusinessId?: string | null;
    active?: boolean;
  };
  cards?: string[];
  changed: boolean;
}

const blankToNull = (v: string | undefined) => (v === undefined ? undefined : v || null);

/** Staff and their cards. People have no code, so rows match on the id that export writes. */
export const peopleTransfer: EntityTransfer = {
  numeric: [],

  async exportRows(db, orgId) {
    const [people, codes] = await Promise.all([
      db.person.findMany({
        where: { orgId },
        include: { credentials: { where: { active: true }, select: { uid: true } } },
        orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      }),
      loadCodes(db, orgId),
    ]);
    return people.map((p) => [
      p.id,
      p.displayName,
      p.jobTitle ?? '',
      p.homeBusinessId ? (codes.businessCode.get(p.homeBusinessId) ?? '') : '',
      p.active ? 'yes' : 'no',
      joinList(p.credentials.map((c) => c.uid)),
    ]);
  },

  async plan(db, orgId, records, present) {
    const [people, codes] = await Promise.all([
      db.person.findMany({ where: { orgId }, include: { credentials: true } }),
      loadCodes(db, orgId),
    ]);
    const byId = new Map(people.map((p) => [p.id, p]));
    const listed = records.flatMap((rec) => {
      const text = cell(rec, present, 'cards');
      return text ? parseUidList(new RowResult(rec.line, '', false), 'cards', text) : [];
    });
    const owners = await uidOwners(db, orgId, listed);

    const rows: RowResult[] = [];
    const ops: PersonOp[] = [];
    const seen = new Map<string, number>();
    const claimed = new Map<string, number>();

    for (const rec of records) {
      const id = rec.values.id ?? '';
      const name = cell(rec, present, 'name');
      const ex = id ? byId.get(id) : undefined;
      const row = new RowResult(rec.line, id || name || '(blank)', !id);
      rows.push(row);
      if (id && !z.uuid().safeParse(id).success) {
        row.error(`id "${id}" is not one this system wrote. Leave it blank to add a person.`);
        continue;
      }
      if (id && !ex) {
        row.error(`No person has id ${id}. Leave it blank to add a person.`);
        continue;
      }
      if (id && seen.has(id)) {
        row.error(`id ${id} is also on row ${seen.get(id)}.`);
        continue;
      }
      if (id) seen.set(id, rec.line);
      if (!ex && !name) row.error('name is required for a new person.');
      if (ex && name === '') row.error('name cannot be blank.');

      const bizText = cell(rec, present, 'home_business')?.toUpperCase();
      const homeBusinessId = bizText
        ? codes.businessByCode.get(bizText)
        : bizText === ''
          ? null
          : undefined;
      if (bizText && !homeBusinessId)
        row.error(`home_business "${bizText}" is not a business code.`);

      const activeText = cell(rec, present, 'active')?.toLowerCase();
      let active: boolean | undefined;
      if (activeText && YES.has(activeText)) active = true;
      else if (activeText && NO.has(activeText)) active = false;
      else if (activeText) row.error(`active must be yes or no, not "${activeText}".`);

      let cards: string[] | undefined;
      const cardText = cell(rec, present, 'cards');
      if (cardText) {
        cards = parseUidList(row, 'cards', cardText);
        for (const uid of cards) {
          const tag = owners.tag.get(uid);
          const card = owners.card.get(uid);
          if (tag) row.error(`card ${uid} is the tag of ${tag.asset.equipmentCode}.`);
          else if (card && card.personId !== ex?.id) {
            row.error(`card ${uid} belongs to ${card.person.displayName}.`);
          }
          const other = claimed.get(uid);
          if (other !== undefined && other !== rec.line)
            row.error(`card ${uid} is also on row ${other}.`);
          claimed.set(uid, rec.line);
        }
      }

      if (ex) {
        row.diff('name', ex.displayName, name);
        row.diff('job_title', ex.jobTitle ?? '', cell(rec, present, 'job_title'));
        row.diff(
          'home_business',
          ex.homeBusinessId ? (codes.businessCode.get(ex.homeBusinessId) ?? '') : '',
          homeBusinessId === undefined
            ? undefined
            : homeBusinessId
              ? codes.businessCode.get(homeBusinessId)
              : '',
        );
        row.diff(
          'active',
          ex.active ? 'yes' : 'no',
          active === undefined ? undefined : active ? 'yes' : 'no',
        );
        if (cards) {
          const current = ex.credentials.filter((c) => c.active).map((c) => c.uid);
          row.diff('cards', joinList(current), joinList(cards));
        }
      }

      ops.push({
        existingId: ex?.id ?? null,
        data: {
          displayName: name || undefined,
          jobTitle: blankToNull(cell(rec, present, 'job_title')),
          homeBusinessId,
          active,
        },
        cards,
        changed: !ex || row.changes.length > 0,
      });
    }

    return {
      rows: rows.map((r) => r.toResult()),
      async apply(tx, ctx) {
        for (const op of ops.filter((o) => o.changed)) {
          const personId = op.existingId
            ? (await tx.person.update({ where: { id: op.existingId }, data: op.data })).id
            : (
                await tx.person.create({
                  data: { ...op.data, orgId: ctx.orgId, displayName: op.data.displayName! },
                })
              ).id;
          if (op.cards) await setCards(tx, ctx.orgId, personId, op.cards);
        }
      },
    };
  },
};

async function setCards(tx: Tx, orgId: string, personId: string, wanted: string[]) {
  const cards = await tx.credential.findMany({ where: { personId } });
  for (const c of cards) {
    const keep = wanted.includes(c.uid);
    if (keep && !c.active) {
      await tx.credential.update({ where: { id: c.id }, data: { active: true, retiredAt: null } });
    } else if (!keep && c.active) {
      await tx.credential.update({
        where: { id: c.id },
        data: { active: false, retiredAt: new Date() },
      });
    }
  }
  const known = new Set(cards.map((c) => c.uid));
  const fresh = wanted.filter((uid) => !known.has(uid));
  if (fresh.length) {
    await tx.credential.createMany({ data: fresh.map((uid) => ({ orgId, personId, uid })) });
  }
}
