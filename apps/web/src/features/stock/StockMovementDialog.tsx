import { useState } from 'react';
import { useReference, useStockMovement } from '../../api/queries';
import { Button, Dialog, ErrorNote, Field, inputClass } from '../../components/ui';

type Movement = 'ISSUE' | 'RECEIVE' | 'ADJUST';

const LABEL: Record<Movement, string> = { ISSUE: 'Issue', RECEIVE: 'Receive', ADJUST: 'Count' };

/** Issue, receive or count one stock item at one location. */
export function StockMovementDialog({
  item,
  locations,
  onClose,
}: {
  item: { id: string; name: string; unit: string };
  locations: { id: string; label: string; qty: number }[];
  onClose: () => void;
}) {
  const reference = useReference();
  const move = useStockMovement();
  const [type, setType] = useState<Movement>('ISSUE');
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [qty, setQty] = useState(1);
  const [personId, setPersonId] = useState('');
  const [note, setNote] = useState('');
  const current = locations.find((l) => l.id === locationId)?.qty ?? 0;

  function submit() {
    const text = note.trim() || undefined;
    const body =
      type === 'ADJUST'
        ? { type, locationId, countedQty: qty, note: text }
        : type === 'ISSUE'
          ? { type, locationId, qty, toPersonId: personId || undefined, note: text }
          : { type, locationId, qty, note: text };
    move.mutate({ itemId: item.id, body }, { onSuccess: onClose });
  }

  return (
    <Dialog open onClose={onClose} title={item.name}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1" role="tablist">
          {(Object.keys(LABEL) as Movement[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={type === m}
              onClick={() => {
                setType(m);
                setQty(m === 'ADJUST' ? current : 1);
              }}
              className={`flex-1 rounded-md py-1.5 text-sm font-semibold ${type === m ? 'bg-white shadow-card' : 'text-slate-500'}`}
            >
              {LABEL[m]}
            </button>
          ))}
        </div>
        <Field label="Location">
          <select
            className={inputClass}
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
          >
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label} ({l.qty} {item.unit})
              </option>
            ))}
          </select>
        </Field>
        <Field label={type === 'ADJUST' ? `Counted (${item.unit})` : `Quantity (${item.unit})`}>
          <input
            type="number"
            min={type === 'ADJUST' ? 0 : 1}
            max={type === 'ISSUE' ? current : undefined}
            required
            className={inputClass}
            value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
          />
        </Field>
        {type === 'ISSUE' && (
          <Field label="Issued to (optional)">
            <select
              className={inputClass}
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
            >
              <option value="">Not recorded</option>
              {reference.data?.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Note (optional)">
          <input
            maxLength={500}
            className={inputClass}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        {move.error && <ErrorNote error={move.error} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!locationId || move.isPending}>
            {LABEL[type]}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
