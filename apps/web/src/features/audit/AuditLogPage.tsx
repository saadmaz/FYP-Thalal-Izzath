import { CustodyEventType } from '@fyp/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { IS_DEMO, qs } from '../../api/client';
import { useAuditLog, useReference } from '../../api/queries';
import {
  Button,
  buttonClass,
  Empty,
  ErrorNote,
  Loading,
  inputClass,
  PageHeader,
  TableCard,
  MobileList,
} from '../../components/ui';
import { EVENT_LABEL, SOURCE_LABEL, dateTime } from '../../lib/format';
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
      <PageHeader
        title="Audit log"
        description="Every custody change, newest first. Events can't be edited or deleted."
        actions={(['csv', 'xlsx'] as const).map((format) =>
          IS_DEMO ? (
            <Button key={format} disabled title="Not available in the demo">
              Export {format.toUpperCase()}
            </Button>
          ) : (
            <a
              key={format}
              href={`/v1/events/export${qs({ ...filters, format })}`}
              download
              className={buttonClass()}
            >
              Export {format.toUpperCase()}
            </a>
          ),
        )}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <select
          aria-label="Event type"
          className={`${inputClass} sm:w-48`}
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
          className={`${inputClass} sm:w-56`}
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
          className={`${inputClass} sm:w-56`}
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
        <label className="flex items-center gap-2 text-sm text-slate-500 sm:ml-2">
          <span className="w-10 sm:w-auto">From</span>
          <input
            type="date"
            aria-label="From date"
            className={`${inputClass} sm:w-40`}
            value={fromDay}
            onChange={(e) => setFromDay(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-500">
          <span className="w-10 sm:w-auto">To</span>
          <input
            type="date"
            aria-label="To date"
            className={`${inputClass} sm:w-40`}
            value={toDay}
            onChange={(e) => setToDay(e.target.value)}
          />
        </label>
      </div>
      {log.error && <ErrorNote error={log.error} />}
      <TableCard className="hidden sm:block">
        {log.isPending ? (
          <Loading />
        ) : events.length === 0 ? (
          <Empty>No events match these filters.</Empty>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Event</th>
                <th>Item</th>
                <th>Details</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td className="text-slate-500 tnum">{dateTime(e.occurredAt)}</td>
                  <td className="font-medium text-charcoal">{EVENT_LABEL[e.type]}</td>
                  <td className="min-w-48 whitespace-normal">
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
                  <td className="min-w-64 whitespace-normal text-slate-600">
                    {describeEvent(e)}
                    {e.note && <span className="text-slate-500"> · “{e.note}”</span>}
                  </td>
                  <td className="text-xs text-slate-500">
                    {e.reader?.name ?? SOURCE_LABEL[e.source]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      {events.length > 0 && (
        <MobileList>
          {events.map((e) => (
            <div key={e.id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-medium text-charcoal">{EVENT_LABEL[e.type]}</p>
                <time className="shrink-0 text-xs text-slate-500 tnum" dateTime={e.occurredAt}>
                  {dateTime(e.occurredAt)}
                </time>
              </div>
              <p className="text-sm text-charcoal">
                {e.asset ? (
                  <Link to={`/assets/${e.asset.id}`} className="hover:underline">
                    {e.asset.name}
                  </Link>
                ) : e.stockItem ? (
                  `${e.stockItem.name}${e.qty !== null ? ` × ${e.qty}` : ''}`
                ) : (
                  '—'
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {describeEvent(e)} · {e.reader?.name ?? SOURCE_LABEL[e.source]}
              </p>
            </div>
          ))}
        </MobileList>
      )}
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
