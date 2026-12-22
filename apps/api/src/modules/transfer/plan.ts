import type { Prisma } from '@fyp/db';
import { LIST_SEPARATOR, NfcUid, type ImportRowResult } from '@fyp/shared';
import type { SheetRecord } from './table';

export type Tx = Prisma.TransactionClient;

export interface ApplyContext {
  orgId: string;
  actorUserId: string;
}

/** What an import would do, and the function that does it inside the caller's transaction. */
export interface ImportPlan {
  rows: ImportRowResult[];
  apply(tx: Tx, ctx: ApplyContext): Promise<void>;
}

export interface EntityTransfer {
  /** Rows of text, in TRANSFER_COLUMNS order. */
  exportRows(db: Tx, orgId: string): Promise<string[][]>;
  /** Columns written as numbers in XLSX. */
  numeric: readonly string[];
  plan(db: Tx, orgId: string, records: SheetRecord[], present: Set<string>): Promise<ImportPlan>;
}

/** Collects the result for one row: changes, errors and the resulting action. */
export class RowResult {
  readonly changes: ImportRowResult['changes'] = [];
  readonly errors: string[] = [];

  constructor(
    readonly line: number,
    public key: string,
    public isNew: boolean,
  ) {}

  /** Records a change if `to` is given (the column is present) and differs from `from`. */
  diff(field: string, from: string, to: string | undefined): boolean {
    if (to === undefined || from === to) return false;
    this.changes.push({ field, from, to });
    return true;
  }

  error(message: string) {
    this.errors.push(message);
  }

  toResult(): ImportRowResult {
    const action = this.errors.length
      ? 'error'
      : this.isNew
        ? 'create'
        : this.changes.length
          ? 'update'
          : 'unchanged';
    return { line: this.line, key: this.key, action, changes: this.changes, errors: this.errors };
  }
}

/** The cell's text, or undefined when the column is not in the file (leave the field alone). */
export const cell = (rec: SheetRecord, present: Set<string>, column: string) =>
  present.has(column) ? (rec.values[column] ?? '') : undefined;

/** A whole number ≥ 0, or blank. Reports and returns undefined when invalid. */
export function parseCount(row: RowResult, field: string, text: string | undefined) {
  if (text === undefined || text === '') return text;
  if (!/^\d+$/.test(text)) {
    row.error(`${field} must be a whole number, not "${text}".`);
    return undefined;
  }
  return String(Number(text));
}

/** A `;`-separated list of UIDs, sorted, in the stored spelling. */
export function parseUidList(row: RowResult, field: string, text: string): string[] {
  const uids = new Set<string>();
  for (const part of text
    .split(LIST_SEPARATOR)
    .map((p) => p.trim())
    .filter(Boolean)) {
    const parsed = NfcUid.safeParse(part);
    if (parsed.success) uids.add(parsed.data);
    else row.error(`${field}: "${part}" is not a UID (8–20 hex digits).`);
  }
  return [...uids].sort();
}

export const joinList = (items: string[]) => [...items].sort().join(LIST_SEPARATOR);

/** Lookup tables shared by the entity planners: businesses and locations by code. */
export async function loadCodes(db: Tx, orgId: string) {
  const [businesses, locations] = await Promise.all([
    db.business.findMany({ where: { orgId }, select: { id: true, code: true } }),
    db.storageLocation.findMany({
      where: { site: { orgId } },
      select: { id: true, path: true, siteId: true, site: { select: { code: true } } },
    }),
  ]);
  const locationLabel = (l: (typeof locations)[number]) => `${l.site.code}:${l.path}`;
  return {
    businessByCode: new Map(businesses.map((b) => [b.code.toUpperCase(), b.id])),
    businessCode: new Map(businesses.map((b) => [b.id, b.code])),
    locationByLabel: new Map(locations.map((l) => [locationLabel(l).toUpperCase(), l])),
    locationLabel: new Map(locations.map((l) => [l.id, locationLabel(l)])),
  };
}
export type Codes = Awaited<ReturnType<typeof loadCodes>>;

/** Checks the UIDs are not used by anything except what `ownedBy` says is fine. */
export async function uidOwners(db: Tx, orgId: string, uids: string[]) {
  const [tags, cards] = await Promise.all([
    db.tag.findMany({
      where: { orgId, uid: { in: uids } },
      select: { uid: true, assetId: true, asset: { select: { equipmentCode: true } } },
    }),
    db.credential.findMany({
      where: { orgId, uid: { in: uids } },
      select: { uid: true, personId: true, person: { select: { displayName: true } } },
    }),
  ]);
  return {
    tag: new Map(tags.map((t) => [t.uid, t])),
    card: new Map(cards.map((c) => [c.uid, c])),
  };
}
