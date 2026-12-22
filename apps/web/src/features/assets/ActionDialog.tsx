import type { AssetActionRequest, AssetDetail, ReferenceData } from '@fyp/shared';
import { useState, type FormEvent } from 'react';
import { useAssetAction } from '../../api/queries';
import { Button, Dialog, ErrorNote, Field, inputClass } from '../../components/ui';

export type WebAction = Exclude<AssetActionRequest['action'], 'MOVE_LOCATION'>;

export const ACTION_LABEL: Record<WebAction, string> = {
  CHECK_OUT: 'Check out',
  LEND: 'Lend to business',
  TRANSFER: 'Hand over',
  CHECK_IN: 'Check in',
  RETURN_LEND: 'Return loan',
  FAULT_REPORTED: 'Report fault',
  SENT_FOR_REPAIR: 'Send for repair',
  REPAIRED: 'Mark repaired',
  RETIRED: 'Retire',
};

const NEEDS_PERSON = new Set<WebAction>(['CHECK_OUT', 'LEND', 'TRANSFER']);
const HOUR = 3_600_000;

export function ActionDialog({
  action,
  asset,
  reference,
  onClose,
}: {
  action: WebAction;
  asset: AssetDetail;
  reference: ReferenceData;
  onClose: () => void;
}) {
  const mutation = useAssetAction(asset.id);
  const [personId, setPersonId] = useState('');
  const [businessId, setBusinessId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [dueHours, setDueHours] = useState(action === 'LEND' ? 48 : 12);
  const [note, setNote] = useState('');

  const people = reference.people.filter((p) => action !== 'TRANSFER' || p.id !== asset.holder?.id);
  const businesses =
    action === 'LEND'
      ? reference.businesses.filter((b) => b.id !== asset.owner.id)
      : reference.businesses;
  const fieldSites = reference.sites.filter((s) => s.type !== 'HUB');

  function build(): AssetActionRequest {
    const text = note.trim() || undefined;
    const dueBackAt = new Date(Date.now() + dueHours * HOUR).toISOString();
    switch (action) {
      case 'CHECK_OUT':
        return {
          action,
          toPersonId: personId,
          forBusinessId: businessId || undefined,
          toSiteId: siteId || undefined,
          dueBackAt,
          note: text,
        };
      case 'LEND':
        return {
          action,
          toPersonId: personId,
          forBusinessId: businessId,
          toSiteId: siteId || undefined,
          dueBackAt,
          note: text,
        };
      case 'TRANSFER':
        return {
          action,
          toPersonId: personId,
          forBusinessId: businessId || undefined,
          toSiteId: siteId || undefined,
          note: text,
        };
      default:
        return { action, note: text };
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate(build(), { onSuccess: onClose });
  }

  const missing = (NEEDS_PERSON.has(action) && !personId) || (action === 'LEND' && !businessId);

  return (
    <Dialog open onClose={onClose} title={`${ACTION_LABEL[action]}: ${asset.name}`}>
      <form onSubmit={submit} className="space-y-4">
        {NEEDS_PERSON.has(action) && (
          <Field label="Person">
            <select
              required
              className={inputClass}
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
            >
              <option value="">Choose…</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.jobTitle ? ` · ${p.jobTitle}` : ''}
                </option>
              ))}
            </select>
          </Field>
        )}
        {NEEDS_PERSON.has(action) && (
          <Field
            label={action === 'LEND' ? 'Lend to business' : 'For business (default: their own)'}
          >
            <select
              required={action === 'LEND'}
              className={inputClass}
              value={businessId}
              onChange={(e) => setBusinessId(e.target.value)}
            >
              <option value="">{action === 'LEND' ? 'Choose…' : 'Default'}</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {NEEDS_PERSON.has(action) && (
          <Field label="Going to (optional)">
            <select
              className={inputClass}
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
            >
              <option value="">Not specified</option>
              {fieldSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {(action === 'CHECK_OUT' || action === 'LEND') && (
          <Field label="Due back in (hours)">
            <input
              type="number"
              min={1}
              max={24 * 30}
              className={inputClass}
              value={dueHours}
              onChange={(e) => setDueHours(Number(e.target.value))}
            />
          </Field>
        )}
        {(action === 'CHECK_IN' || action === 'RETURN_LEND' || action === 'REPAIRED') && (
          <p className="text-sm text-slate-500">
            Goes back to its home bay{asset.homeLocation ? ` (${asset.homeLocation.path})` : ''}.
          </p>
        )}
        <Field label={action === 'FAULT_REPORTED' ? 'What is wrong?' : 'Note (optional)'}>
          <textarea
            rows={2}
            maxLength={500}
            required={action === 'FAULT_REPORTED'}
            className={inputClass}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        {mutation.error && <ErrorNote error={mutation.error} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            variant={action === 'RETIRED' || action === 'FAULT_REPORTED' ? 'danger' : 'primary'}
            disabled={missing || mutation.isPending}
          >
            {mutation.isPending ? 'Saving…' : ACTION_LABEL[action]}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
