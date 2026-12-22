import { applyStockMovementInTx } from '../stock/stock.service';
import { RowResult, cell, loadCodes, parseCount, type EntityTransfer } from './plan';
import type { SheetRecord } from './table';

const ITEM_FIELDS = [
  'barcode',
  'name',
  'description',
  'unit',
  'owner',
  'reorder_level',
  'max_qty',
  'colour',
] as const;

interface ItemOp {
  existingId: string | null;
  sku: string;
  data: {
    barcode?: string | null;
    name?: string;
    description?: string | null;
    unit?: string;
    ownerBusinessId?: string | null;
    reorderLevel?: number;
    maxQty?: number | null;
    colour?: string | null;
  };
  /** Counted quantities to record, per location id. */
  counts: { locationId: string; qty: number }[];
  changed: boolean;
}

const blankToNull = (v: string | undefined) => (v === undefined ? undefined : v || null);

export const stockTransfer: EntityTransfer = {
  numeric: ['reorder_level', 'max_qty', 'qty'],

  async exportRows(db, orgId) {
    const [items, codes] = await Promise.all([
      db.stockItem.findMany({
        where: { orgId },
        include: { levels: true },
        orderBy: { sku: 'asc' },
      }),
      loadCodes(db, orgId),
    ]);
    return items.flatMap((item) => {
      const base = [
        item.sku,
        item.barcode ?? '',
        item.name,
        item.description ?? '',
        item.unit,
        item.ownerBusinessId ? (codes.businessCode.get(item.ownerBusinessId) ?? '') : '',
        String(item.reorderLevel),
        item.maxQty === null ? '' : String(item.maxQty),
        item.colour ?? '',
      ];
      const levels = item.levels
        .map((l) => ({ label: codes.locationLabel.get(l.locationId) ?? '', qty: l.qty }))
        .sort((a, b) => a.label.localeCompare(b.label));
      return levels.length
        ? levels.map((l) => [...base, l.label, String(l.qty)])
        : [[...base, '', '']];
    });
  },

  async plan(db, orgId, records, present) {
    const [items, codes] = await Promise.all([
      db.stockItem.findMany({ where: { orgId }, include: { levels: true } }),
      loadCodes(db, orgId),
    ]);
    const bySku = new Map(items.map((i) => [i.sku.toUpperCase(), i]));
    const byBarcode = new Map(items.filter((i) => i.barcode).map((i) => [i.barcode!, i]));

    // Rows are grouped by item: the first row of an item carries its details.
    const rows = records.map((rec) => new RowResult(rec.line, '', false));
    const groups = new Map<string, { rec: SheetRecord; row: RowResult }[]>();
    records.forEach((rec, i) => {
      const row = rows[i]!;
      let sku = rec.values.sku ?? '';
      const barcode = cell(rec, present, 'barcode');
      if (!sku && barcode) sku = byBarcode.get(barcode)?.sku ?? '';
      row.key = sku || barcode || '(blank)';
      if (!sku) {
        return row.error(
          barcode ? `No item has barcode ${barcode}; a new item needs a sku.` : 'sku is required.',
        );
      }
      const key = sku.toUpperCase();
      groups.set(key, [...(groups.get(key) ?? []), { rec, row }]);
    });

    const ops: ItemOp[] = [];
    for (const group of groups.values()) {
      const [{ rec: first, row: firstRow }] = group as [{ rec: SheetRecord; row: RowResult }];
      const ex = bySku.get((first.values.sku || firstRow.key).toUpperCase());
      const sku = ex?.sku ?? first.values.sku!;
      const isNew = !ex;
      for (const { row } of group) row.isNew = isNew;

      // Later rows may repeat the item details, but must not contradict the first row.
      for (const { rec, row } of group.slice(1)) {
        for (const f of ITEM_FIELDS) {
          const v = cell(rec, present, f);
          if (v && v !== (first.values[f] ?? '')) {
            row.error(`${f} "${v}" differs from row ${first.line} for the same item.`);
          }
        }
      }

      const v = (f: string) => cell(first, present, f);
      const name = v('name');
      const unit = v('unit');
      if (isNew && !name) firstRow.error('name is required for a new item.');
      if (isNew && !unit) firstRow.error('unit is required for a new item.');
      if (!isNew && name === '') firstRow.error('name cannot be blank.');
      if (!isNew && unit === '') firstRow.error('unit cannot be blank.');
      const ownerText = v('owner')?.toUpperCase();
      const ownerBusinessId = ownerText
        ? codes.businessByCode.get(ownerText)
        : ownerText === ''
          ? null
          : undefined;
      if (ownerText && !ownerBusinessId)
        firstRow.error(`owner "${ownerText}" is not a business code.`);
      const reorder = parseCount(firstRow, 'reorder_level', v('reorder_level'));
      const maxQty = parseCount(firstRow, 'max_qty', v('max_qty'));
      const barcode = v('barcode');
      const barcodeOwner = barcode ? byBarcode.get(barcode) : undefined;
      if (barcodeOwner && barcodeOwner.id !== ex?.id) {
        firstRow.error(`barcode ${barcode} belongs to ${barcodeOwner.sku}.`);
      }

      if (ex) {
        firstRow.diff('barcode', ex.barcode ?? '', barcode);
        firstRow.diff('name', ex.name, name);
        firstRow.diff('description', ex.description ?? '', v('description'));
        firstRow.diff('unit', ex.unit, unit);
        firstRow.diff(
          'owner',
          ex.ownerBusinessId ? (codes.businessCode.get(ex.ownerBusinessId) ?? '') : '',
          ownerBusinessId === undefined
            ? undefined
            : ownerBusinessId
              ? codes.businessCode.get(ownerBusinessId)
              : '',
        );
        firstRow.diff('reorder_level', String(ex.reorderLevel), reorder === '' ? '0' : reorder);
        firstRow.diff('max_qty', ex.maxQty === null ? '' : String(ex.maxQty), maxQty);
        firstRow.diff('colour', ex.colour ?? '', v('colour'));
      }

      // Quantities: each location row is a stock count for that bay.
      const counts: ItemOp['counts'] = [];
      const seenAt = new Map<string, number>();
      for (const { rec, row } of group) {
        const label = cell(rec, present, 'location');
        const qtyText = parseCount(row, 'qty', cell(rec, present, 'qty'));
        if (!label) {
          if (qtyText) row.error('qty needs a location (SITE:path).');
          continue;
        }
        const loc = codes.locationByLabel.get(label.toUpperCase());
        row.key = `${sku} @ ${label}`;
        if (!loc) {
          row.error(
            `location "${label}" is not a location (write SITE:path, e.g. CENTRAL:R1/S04/B3).`,
          );
          continue;
        }
        if (seenAt.has(loc.id)) {
          row.error(`location ${label} is also on row ${seenAt.get(loc.id)} for this item.`);
          continue;
        }
        seenAt.set(loc.id, rec.line);
        if (qtyText === undefined || qtyText === '') {
          if (present.has('qty')) row.error('qty is required with a location.');
          continue;
        }
        const current = ex?.levels.find((l) => l.locationId === loc.id)?.qty ?? 0;
        const label2 = codes.locationLabel.get(loc.id)!;
        if (row.diff(`qty @ ${label2}`, ex ? String(current) : '', qtyText) || isNew) {
          counts.push({ locationId: loc.id, qty: Number(qtyText) });
        }
      }

      ops.push({
        existingId: ex?.id ?? null,
        sku,
        data: {
          barcode: blankToNull(barcode),
          name: name || undefined,
          description: blankToNull(v('description')),
          unit: unit || undefined,
          ownerBusinessId,
          reorderLevel: reorder === undefined ? undefined : Number(reorder || 0),
          maxQty: maxQty === undefined ? undefined : maxQty === '' ? null : Number(maxQty),
          colour: blankToNull(v('colour')),
        },
        counts,
        changed: isNew || group.some(({ row }) => row.changes.length > 0),
      });
    }

    return {
      rows: rows.map((r) => r.toResult()),
      async apply(tx, ctx) {
        for (const op of ops.filter((o) => o.changed)) {
          const id = op.existingId
            ? (await tx.stockItem.update({ where: { id: op.existingId }, data: op.data })).id
            : (
                await tx.stockItem.create({
                  data: {
                    ...op.data,
                    orgId: ctx.orgId,
                    sku: op.sku,
                    name: op.data.name!,
                    unit: op.data.unit!,
                  },
                })
              ).id;
          for (const c of op.counts) {
            await applyStockMovementInTx(tx, {
              orgId: ctx.orgId,
              stockItemId: id,
              locationId: c.locationId,
              movement: 'ADJUST',
              qty: c.qty,
              source: 'IMPORT',
              actorUserId: ctx.actorUserId,
              note: 'Stock count by import',
            });
          }
        }
      },
    };
  },
};
