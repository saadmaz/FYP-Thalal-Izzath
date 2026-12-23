import { useCan } from '../../api/auth';
import type { MaintenanceDueItem } from '@fyp/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { useMaintenanceDue, useRecordService, useReference } from '../../api/queries';
import {
  Badge,
  Button,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  Loading,
  inputClass,
  PageHeader,
  TableCard,
  MobileList,
  EqCode,
} from '../../components/ui';
import { dateTime, relativeTime, type Tone } from '../../lib/format';

const STATE: Record<MaintenanceDueItem['state'], [Tone, string]> = {
  OVERDUE: ['rose', 'Overdue'],
  DUE: ['amber', 'Due soon'],
  OK: ['green', 'OK'],
};

export function MaintenancePage() {
  const due = useMaintenanceDue();
  const [selected, setSelected] = useState<MaintenanceDueItem>();
  const canRecord = useCan('maintenance.record');
  return (
    <section className="space-y-4">
      <PageHeader title="Maintenance" description="Service plans for every asset, overdue first" />
      {due.error && <ErrorNote error={due.error} />}
      <TableCard className="hidden sm:block">
        {due.isPending ? (
          <Loading />
        ) : due.data?.length === 0 ? (
          <Empty>No assets are under a service plan.</Empty>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Plan</th>
                <th>Status</th>
                <th>Last service</th>
                <th>Next due</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {due.data?.map((row) => {
                const [tone, label] = STATE[row.state];
                return (
                  <tr key={`${row.asset.id}-${row.plan.id}`}>
                    <td className="min-w-56 whitespace-normal">
                      <Link
                        to={`/assets/${row.asset.id}`}
                        className="font-medium text-charcoal hover:underline"
                      >
                        {row.asset.name}
                      </Link>
                      <EqCode code={row.asset.equipmentCode} className="block text-xs" />
                    </td>
                    <td className="min-w-48 whitespace-normal">
                      {row.plan.name}
                      {row.plan.intervalDays && (
                        <span className="text-slate-500">
                          {' '}
                          · every {row.plan.intervalDays} days
                        </span>
                      )}
                    </td>
                    <td>
                      <Badge tone={tone}>{label}</Badge>
                    </td>
                    <td className="text-slate-500">
                      {row.lastDoneAt ? dateTime(row.lastDoneAt) : 'Never'}
                    </td>
                    <td className={`${row.state === 'OVERDUE' ? 'font-semibold text-coral' : ''}`}>
                      {row.nextDueAt ? relativeTime(row.nextDueAt) : '—'}
                    </td>
                    <td className="text-right">
                      {canRecord && (
                        <Button onClick={() => setSelected(row)}>Record service</Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </TableCard>
      {due.data && due.data.length > 0 && (
        <MobileList>
          {due.data.map((row) => {
            const [tone, label] = STATE[row.state];
            return (
              <div key={`${row.asset.id}-${row.plan.id}`} className="space-y-2 px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <Link to={`/assets/${row.asset.id}`} className="min-w-0">
                    <p className="font-medium text-charcoal">{row.asset.name}</p>
                    <EqCode code={row.asset.equipmentCode} className="block text-xs" />
                  </Link>
                  <Badge tone={tone}>{label}</Badge>
                </div>
                <p className="text-xs text-slate-500">
                  {row.plan.name}
                  {row.plan.intervalDays && ` · every ${row.plan.intervalDays} days`}
                </p>
                <div className="flex items-center justify-between gap-3">
                  <p
                    className={`text-xs ${row.state === 'OVERDUE' ? 'font-semibold text-coral' : 'text-slate-600'}`}
                  >
                    {row.nextDueAt ? `Due ${relativeTime(row.nextDueAt)}` : 'No due date'}
                  </p>
                  {canRecord && (
                    <Button size="sm" onClick={() => setSelected(row)}>
                      Record service
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </MobileList>
      )}
      {selected && <RecordServiceDialog row={selected} onClose={() => setSelected(undefined)} />}
    </section>
  );
}

function RecordServiceDialog({ row, onClose }: { row: MaintenanceDueItem; onClose: () => void }) {
  const reference = useReference();
  const record = useRecordService();
  const [personId, setPersonId] = useState('');
  const [notes, setNotes] = useState('');
  return (
    <Dialog open onClose={onClose} title={`${row.plan.name}: ${row.asset.name}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          record.mutate(
            {
              assetId: row.asset.id,
              planId: row.plan.id,
              performedById: personId || undefined,
              notes: notes.trim() || undefined,
            },
            { onSuccess: onClose },
          );
        }}
      >
        <Field label="Done by">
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
        <Field label="Notes">
          <textarea
            rows={3}
            maxLength={1000}
            className={inputClass}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
        {record.error && <ErrorNote error={record.error} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={record.isPending}>
            Record as done today
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
