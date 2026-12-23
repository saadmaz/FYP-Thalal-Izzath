import type { KitView } from '@fyp/shared';
import { useState, type DragEvent } from 'react';
import { useCan } from '../../api/auth';
import { useAddKitLine, useCreateKit, useKits } from '../../api/queries';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  Loading,
  inputClass,
} from '../../components/ui';
import { isItemDrag, readDrag, type DragItem } from '../../lib/dnd';
import { relativeTime } from '../../lib/format';
import { KitDialog } from './KitDialog';

/** Crates beside the rack: drag items from the shelf panel onto a ready crate to pack it. */
export function CratesColumn() {
  const kits = useKits();
  const addLine = useAddKitLine();
  const [openKitId, setOpenKitId] = useState<string>();
  const [pendingStock, setPendingStock] = useState<{
    kit: KitView;
    item: Extract<DragItem, { kind: 'stock' }>;
  }>();
  const [creating, setCreating] = useState(false);
  const canManage = useCan('kits.manage');
  const openKit = kits.data?.find((k) => k.id === openKitId);

  function drop(kit: KitView, item: DragItem) {
    if (item.kind === 'asset') addLine.mutate({ kitId: kit.id, line: { assetId: item.id } });
    else setPendingStock({ kit, item });
  }

  return (
    <Card>
      <CardHeader
        title="Crates"
        subtitle="Drag items from a shelf onto a ready crate"
        actions={
          canManage && (
            <Button size="sm" onClick={() => setCreating(true)}>
              New crate
            </Button>
          )
        }
      />
      <div className="space-y-3 bg-slate-50/50 p-4 sm:p-6">
        {addLine.error && <ErrorNote error={addLine.error} />}
        {kits.isPending ? (
          <Loading />
        ) : kits.data?.length === 0 ? (
          <Empty>No crates yet.</Empty>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {kits.data?.map((kit) => (
              <CrateCard
                key={kit.id}
                kit={kit}
                onOpen={() => setOpenKitId(kit.id)}
                onDrop={(item) => drop(kit, item)}
              />
            ))}
          </div>
        )}
      </div>
      {openKit && <KitDialog kit={openKit} onClose={() => setOpenKitId(undefined)} />}
      {pendingStock && (
        <StockQtyDialog
          kit={pendingStock.kit}
          item={pendingStock.item}
          onClose={() => setPendingStock(undefined)}
          onConfirm={(qty) =>
            addLine.mutate(
              { kitId: pendingStock.kit.id, line: { stockItemId: pendingStock.item.id, qty } },
              { onSettled: () => setPendingStock(undefined) },
            )
          }
        />
      )}
      {creating && <CreateKitDialog onClose={() => setCreating(false)} />}
    </Card>
  );
}

function CrateCard({
  kit,
  onOpen,
  onDrop,
}: {
  kit: KitView;
  onOpen: () => void;
  onDrop: (item: DragItem) => void;
}) {
  const [over, setOver] = useState(false);
  const ready = kit.state === 'READY';
  const accepts = (e: DragEvent) => ready && isItemDrag(e);
  return (
    <button
      type="button"
      onClick={onOpen}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const item = readDrag(e);
        if (accepts(e) && item) {
          e.preventDefault();
          onDrop(item);
        }
      }}
      className={`block w-full overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 hover:shadow-card-hover ${
        over
          ? 'border-emerald-400 bg-emerald-50 ring-4 ring-emerald-500/15'
          : ready
            ? 'border-slate-200/70 bg-white shadow-card'
            : 'border-amber-200 bg-amber-50/40 shadow-card'
      }`}
    >
      <div className="h-1.5" style={{ background: kit.colour ?? '#94a3b8' }} />
      <div className="space-y-2.5 p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 truncate text-sm font-bold text-charcoal">{kit.name}</p>
          {kit.overdue ? (
            <Badge tone="rose">Overdue</Badge>
          ) : (
            <Badge tone={ready ? 'green' : 'amber'}>{ready ? 'Ready' : 'Out'}</Badge>
          )}
        </div>
        {kit.lines.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-3 text-center text-xs text-slate-400">
            {ready ? 'Empty. Drop items here.' : 'Empty'}
          </p>
        ) : (
          <ul className="space-y-0.5 text-xs text-slate-600">
            {kit.lines.slice(0, 4).map((line) => (
              <li key={line.id} className="truncate">
                {line.asset?.name ?? `${line.stockItem?.name} × ${line.qty}`}
              </li>
            ))}
            {kit.lines.length > 4 && (
              <li className="text-slate-500">+{kit.lines.length - 4} more</li>
            )}
          </ul>
        )}
        <p className="flex justify-between border-t border-slate-100 pt-2 text-xs text-slate-500">
          <span>{kit.lead?.name ?? 'No lead'}</span>
          <span>
            {kit.state === 'OUT' && kit.dueBackAt
              ? `due ${relativeTime(kit.dueBackAt)}`
              : `${kit.lines.length} lines`}
          </span>
        </p>
      </div>
    </button>
  );
}

function StockQtyDialog({
  kit,
  item,
  onClose,
  onConfirm,
}: {
  kit: KitView;
  item: Extract<DragItem, { kind: 'stock' }>;
  onClose: () => void;
  onConfirm: (qty: number) => void;
}) {
  const [qty, setQty] = useState(1);
  return (
    <Dialog open onClose={onClose} title={`Add ${item.name} to ${kit.name}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(qty);
        }}
      >
        <Field label={`Quantity (${item.unit}, ${item.available} on this shelf)`}>
          <input
            type="number"
            min={1}
            required
            className={inputClass}
            value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
          />
        </Field>
        <p className="text-xs text-slate-500">
          Stock is taken off the shelf when the crate goes out, not now.
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={qty < 1}>
            Add
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function CreateKitDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateKit();
  const [name, setName] = useState('');
  return (
    <Dialog open onClose={onClose} title="New crate">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ name: name.trim() }, { onSuccess: onClose });
        }}
      >
        <Field label="Name">
          <input
            required
            maxLength={100}
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Van 2 weekend crate"
          />
        </Field>
        {create.error && <ErrorNote error={create.error} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim() || create.isPending}>
            Create
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
