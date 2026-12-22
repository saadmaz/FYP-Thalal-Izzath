import { useCan } from '../../api/auth';
import type { KitView } from '@fyp/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import {
  useAddKitLine,
  useAssets,
  useKitIn,
  useKitOut,
  useReference,
  useRemoveKitLine,
  useStockItems,
} from '../../api/queries';
import { Badge, Button, Dialog, ErrorNote, Field, inputClass } from '../../components/ui';
import { STATUS_LABEL, STATUS_TONE, dateTime } from '../../lib/format';

const HOUR = 3_600_000;

/** Contents of a crate, and the form to send it out or take it back. */
export function KitDialog({ kit, onClose }: { kit: KitView; onClose: () => void }) {
  const remove = useRemoveKitLine();
  const canManage = useCan('kits.manage');
  // Without kits.manage the crate is shown read-only.
  const ready = kit.state === 'READY' && canManage;
  return (
    <Dialog open onClose={onClose} title={kit.name}>
      <div className="space-y-4">
        <p className="text-sm text-slate-500">
          {kit.state === 'READY'
            ? 'Ready. Everything below goes out together, in one step.'
            : `Out with ${kit.lead?.name ?? 'unknown'} since ${kit.outAt ? dateTime(kit.outAt) : '?'}${
                kit.dueBackAt ? `, due ${dateTime(kit.dueBackAt)}` : ''
              }.`}
        </p>
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
          {kit.lines.length === 0 && (
            <li className="p-3 text-sm text-slate-400">
              Empty. Drag items from a shelf onto the crate.
            </li>
          )}
          {kit.lines.map((line) => (
            <li key={line.id} className="flex items-center justify-between gap-2 p-3 text-sm">
              <span className="min-w-0">
                {line.asset ? (
                  <Link
                    to={`/assets/${line.asset.id}`}
                    className="font-semibold text-charcoal hover:underline"
                  >
                    {line.asset.name}
                  </Link>
                ) : (
                  <span className="font-semibold text-charcoal">
                    {line.stockItem?.name} × {line.qty} {line.stockItem?.unit}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {line.asset && (
                  <Badge tone={STATUS_TONE[line.asset.status]}>
                    {STATUS_LABEL[line.asset.status]}
                  </Badge>
                )}
                {ready && (
                  <button
                    type="button"
                    className="text-xs text-slate-400 hover:text-coral"
                    aria-label="Remove from crate"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate({ kitId: kit.id, lineId: line.id })}
                  >
                    Remove
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {remove.error && <ErrorNote error={remove.error} />}
        {ready && <AddLineForm kit={kit} />}
        {ready && <SendOutForm kit={kit} onDone={onClose} />}
        {kit.state === 'OUT' && canManage && <ReturnForm kit={kit} onDone={onClose} />}
      </div>
    </Dialog>
  );
}

function SendOutForm({ kit, onDone }: { kit: KitView; onDone: () => void }) {
  const reference = useReference();
  const out = useKitOut();
  const [leadId, setLeadId] = useState(kit.lead?.id ?? '');
  const [businessId, setBusinessId] = useState(kit.forBusiness?.id ?? '');
  const [siteId, setSiteId] = useState('');
  const [hours, setHours] = useState(12);
  return (
    <form
      className="space-y-3 border-t border-slate-100 pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        out.mutate(
          {
            kitId: kit.id,
            body: {
              leadPersonId: leadId || undefined,
              forBusinessId: businessId || undefined,
              toSiteId: siteId || undefined,
              dueBackAt: new Date(Date.now() + hours * HOUR).toISOString(),
            },
          },
          { onSuccess: onDone },
        );
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Taken by">
          <select
            required
            className={inputClass}
            value={leadId}
            onChange={(e) => setLeadId(e.target.value)}
          >
            <option value="">Choose…</option>
            {reference.data?.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="For business">
          <select
            className={inputClass}
            value={businessId}
            onChange={(e) => setBusinessId(e.target.value)}
          >
            <option value="">Their own</option>
            {reference.data?.businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Going to">
          <select className={inputClass} value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            <option value="">Not specified</option>
            {reference.data?.sites
              .filter((s) => s.type !== 'HUB')
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Back in (hours)">
          <input
            type="number"
            min={1}
            max={720}
            className={inputClass}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
          />
        </Field>
      </div>
      {out.error && <ErrorNote error={out.error} />}
      <div className="flex justify-end">
        <Button
          type="submit"
          variant="primary"
          disabled={!leadId || kit.lines.length === 0 || out.isPending}
        >
          {out.isPending ? 'Sending…' : 'Send crate out'}
        </Button>
      </div>
    </form>
  );
}

function ReturnForm({ kit, onDone }: { kit: KitView; onDone: () => void }) {
  const back = useKitIn();
  const stockLines = kit.lines.filter((l) => l.stockItem);
  const [unused, setUnused] = useState<Record<string, number>>({});
  return (
    <form
      className="space-y-3 border-t border-slate-100 pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        const returns = Object.entries(unused)
          .filter(([, qty]) => qty > 0)
          .map(([stockItemId, qty]) => ({ stockItemId, qty }));
        back.mutate({ kitId: kit.id, body: { returns } }, { onSuccess: onDone });
      }}
    >
      {stockLines.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Unused consumables coming back
          </p>
          {stockLines.map((line) => (
            <label key={line.id} className="flex items-center justify-between gap-3 text-sm">
              <span>
                {line.stockItem!.name} <span className="text-slate-400">(sent {line.qty})</span>
              </span>
              <input
                type="number"
                min={0}
                max={line.qty}
                className={`${inputClass} w-24`}
                value={unused[line.stockItem!.id] ?? 0}
                onChange={(e) =>
                  setUnused((u) => ({ ...u, [line.stockItem!.id]: Number(e.target.value) }))
                }
              />
            </label>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500">
        Every asset that went out with this crate goes back to its home bay.
      </p>
      {back.error && <ErrorNote error={back.error} />}
      <div className="flex justify-end">
        <Button type="submit" variant="primary" disabled={back.isPending}>
          {back.isPending ? 'Returning…' : 'Return crate'}
        </Button>
      </div>
    </form>
  );
}

/** Keyboard-friendly alternative to dragging items onto the crate. */
function AddLineForm({ kit }: { kit: KitView }) {
  const assets = useAssets({ status: 'AVAILABLE' });
  const stock = useStockItems();
  const add = useAddKitLine();
  const [choice, setChoice] = useState('');
  const [qty, setQty] = useState(1);
  const packed = new Set(kit.lines.map((l) => l.asset?.id).filter(Boolean));
  const isStock = choice.startsWith('stock:');
  const id = choice.slice(choice.indexOf(':') + 1);

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate(
          { kitId: kit.id, line: isStock ? { stockItemId: id, qty } : { assetId: id } },
          { onSuccess: () => setChoice('') },
        );
      }}
    >
      <div className="flex-1">
        <Field label="Add to crate">
          <select className={inputClass} value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Choose an item…</option>
            <optgroup label="Equipment in store">
              {assets.data
                ?.filter((a) => !packed.has(a.id) && !a.kitId)
                .map((a) => (
                  <option key={a.id} value={`asset:${a.id}`}>
                    {a.name}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Consumables">
              {stock.data?.map((s) => (
                <option key={s.id} value={`stock:${s.id}`}>
                  {s.name} ({s.total} {s.unit})
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
      </div>
      {isStock && (
        <input
          type="number"
          min={1}
          aria-label="Quantity"
          className={`${inputClass} w-20`}
          value={qty}
          onChange={(e) => setQty(Number(e.target.value))}
        />
      )}
      <Button type="submit" disabled={!choice || add.isPending}>
        Add
      </Button>
      {add.error && <ErrorNote error={add.error} />}
    </form>
  );
}
