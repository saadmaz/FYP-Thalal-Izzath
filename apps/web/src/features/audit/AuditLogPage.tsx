import { CustodyEventType } from '@fyp/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { qs } from '../../api/client';
import { useAuditLog, useReference } from '../../api/queries';
import {
  Button,
  Card,
  Empty,
  ErrorNote,
  Loading,
  SectionTitle,
  inputClass,
} from '../../components/ui';
import { EVENT_LABEL, dateTime } from '../../lib/format';
import { describeEvent } from '../assets/HistoryTimeline';

export function AuditLogPage() {
  const reference = useReference();
  const [type, setType] = useState<CustodyEventType | ''>('');
  const [personId, setPersonId] = useState('');
  const [businessId, setBusinessId] = useState('');
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const filters = {
    ...(type && { type }),
    ...(personId && { personId }),
    ...(businessId && { businessId }),
    ...(fromDay && { from: startOfDay(fromDay) }),
    ...(toDay && { to: startOfDay(toDay, 1) }),
  };
  const log = useAuditLog(filters);
  const events = log.data?.pages.flatMap((p) => p.events) ?? [];

  return (
    <section className="space-y-4">
      <SectionTitle
        title="Audit log"
        subtitle="Every custody change, newest first. Events can't be edited or deleted."
      />
      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Event type"
          className={`${inputClass} w-48`}
          value={type}
          onChange={(e) => setType(e.target.value as CustodyEventType | '')}
        >
          <option value="">All events</option>
          {CustodyEventType.options.map((t) => (
            <option key={t} value={t}>
              {EVENT_LABEL[t]}
            </option>
          ))}
        </select>
        <select
          aria-label="Person"
          className={`${inputClass} w-56`}
          value={personId}
          onChange={(e) => setPersonId(e.target.value)}
        >
          <option value="">Anyone</option>
          {reference.data?.people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Business"
          className={`${inputClass} w-56`}
          value={businessId}
          onChange={(e) => setBusinessId(e.target.value)}
        >
          <option value="">Any business</option>
          {reference.data?.businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-500">
          From
          <input
            type="date"
            aria-label="From date"
            className={`${inputClass} w-40`}
            value={fromDay}
            onChange={(e) => setFromDay(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-500">
          To
          <input
            type="date"
            aria-label="To date"
            className={`${inputClass} w-40`}
            value={toDay}
            onChange={(e) => setToDay(e.target.value)}
          />
        </label>
        <div className="ml-auto flex gap-2">
          {(['csv', 'xlsx'] as const).map((format) => (
            <a
              key={format}
              href={`/v1/events/export${qs({ ...filters, format })}`}
              download
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-charcoal hover:bg-slate-50"
            >
              Export {format.toUpperCase()}
            </a>
          ))}
        </div>
      </div>
      {log.error && <ErrorNote error={log.error} />}
      <Card className="overflow-x-auto">
        {log.isPending ? (
          <Loading />
        ) : events.length === 0 ? (
          <Empty>No events match these filters.</Empty>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {events.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                    {dateTime(e.occurredAt)}
                  </td>
                  <td className="px-4 py-3 font-semibold text-charcoal">{EVENT_LABEL[e.type]}</td>
                  <td className="px-4 py-3">
                    {e.asset ? (
                      <Link to={`/assets/${e.asset.id}`} className="hover:underline">
                        {e.asset.name}
                      </Link>
                    ) : e.stockItem ? (
                      `${e.stockItem.name}${e.qty !== null ? ` × ${e.qty}` : ''}`
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {describeEvent(e)}
                    {e.note && <span className="text-slate-400"> · “{e.note}”</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">{e.reader?.name ?? e.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {log.hasNextPage && (
        <div className="text-center">
          <Button onClick={() => void log.fetchNextPage()} disabled={log.isFetchingNextPage}>
            {log.isFetchingNextPage ? 'Loading…' : 'Load older events'}
          </Button>
        </div>
      )}
    </section>
  );
}

/** Local midnight of a yyyy-mm-dd day (plus `addDays`) as an ISO time; "to" is exclusive. */
function startOfDay(day: string, addDays = 0): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y!, m! - 1, d! + addDays).toISOString();
}
