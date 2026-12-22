import type { CustodyEventView } from '@fyp/shared';
import { Empty } from '../../components/ui';
import { EVENT_LABEL, dateTime } from '../../lib/format';

const SOURCE_LABEL: Record<CustodyEventView['source'], string> = {
  NFC_READER: 'NFC reader',
  WEB: 'Web',
  MOBILE_WEB_NFC: 'Phone NFC',
  IMPORT: 'Import',
  SYSTEM: 'System',
};

/** One sentence per event, from the fields that event sets. */
export function describeEvent(e: CustodyEventView): string {
  const parts: string[] = [];
  if (e.fromPerson && e.toPerson) parts.push(`${e.fromPerson.name} → ${e.toPerson.name}`);
  else if (e.toPerson) parts.push(`to ${e.toPerson.name}`);
  else if (e.fromPerson) parts.push(`from ${e.fromPerson.name}`);
  if (e.forBusiness) parts.push(`for ${e.forBusiness.name}`);
  const to = e.toLocation?.name ?? e.toSite?.name;
  if (to) parts.push(`at ${to}`);
  return parts.join(' · ');
}

export function HistoryTimeline({ events }: { events: CustodyEventView[] }) {
  if (events.length === 0) return <Empty>No history yet.</Empty>;
  return (
    <ol className="relative space-y-5 border-l-2 border-slate-100 pl-5">
      {events.map((e) => (
        <li key={e.id} className="relative">
          <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-mint" />
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-charcoal">{EVENT_LABEL[e.type]}</p>
            <time className="text-xs text-slate-500" dateTime={e.occurredAt}>
              {dateTime(e.occurredAt)}
            </time>
          </div>
          <p className="text-sm text-slate-600">{describeEvent(e)}</p>
          <p className="text-xs text-slate-500">
            {SOURCE_LABEL[e.source]}
            {e.reader ? ` · ${e.reader.name}` : ''}
            {e.note ? ` · “${e.note}”` : ''}
          </p>
        </li>
      ))}
    </ol>
  );
}
