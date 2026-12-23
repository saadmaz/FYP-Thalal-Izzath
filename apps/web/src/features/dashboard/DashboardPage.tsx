import { useState } from 'react';
import { useRack, useReference, useSummary } from '../../api/queries';
import {
  Card,
  CardHeader,
  ErrorNote,
  Loading,
  PageHeader,
  SectionTitle,
  inputClass,
} from '../../components/ui';
import { RackVisualizer } from '../rack/RackVisualizer';
import { CratesColumn } from '../kits/CratesColumn';
import { ShelfPanel } from '../rack/ShelfPanel';
import { AlertFeed } from '../alerts/AlertFeed';
import { ActivityFeed } from './ActivityFeed';
import { KpiCards } from './KpiCards';

export function DashboardPage() {
  const summary = useSummary();
  const reference = useReference();
  const [siteId, setSiteId] = useState<string>();
  const hubs = reference.data?.sites.filter((s) => s.type === 'HUB') ?? [];
  const activeSiteId = siteId ?? hubs[0]?.id;
  const rack = useRack(activeSiteId);
  const shelves = rack.data?.racks.flatMap((r) => r.shelves) ?? [];
  const [shelfId, setShelfId] = useState<string>();
  // Default to the top shelf, as on the physical rack.
  const selected = shelves.find((s) => s.id === shelfId) ?? shelves.at(-1);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Where every piece of shared equipment is right now, and what needs attention."
        actions={
          hubs.length > 1 && (
            <select
              aria-label="Storage site"
              className={`${inputClass} sm:w-56`}
              value={activeSiteId}
              onChange={(e) => {
                setSiteId(e.target.value);
                setShelfId(undefined);
              }}
            >
              {hubs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          )
        }
      />

      {summary.error ? (
        <ErrorNote error={summary.error} />
      ) : summary.data ? (
        <KpiCards summary={summary.data} />
      ) : (
        <Loading />
      )}

      <section className="space-y-4">
        <SectionTitle
          title="Storage rack"
          subtitle="Select a shelf to inspect its contents. Drag items onto a ready crate to pack it."
        />
        {rack.error && <ErrorNote error={rack.error} />}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[22rem_minmax(0,1fr)]">
          <div>
            <Card>
              <CardHeader
                title={rack.data?.site.name ?? 'Physical rack'}
                subtitle="Physical rack"
                actions={
                  <span className="rounded-full border border-emerald-200/70 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 tnum">
                    {shelves.length} tiers
                  </span>
                }
              />
              <div className="px-5 py-6">
                {rack.isPending ? (
                  <Loading />
                ) : (
                  <RackVisualizer
                    shelves={shelves}
                    selectedId={selected?.id}
                    onSelect={setShelfId}
                  />
                )}
              </div>
            </Card>
          </div>
          <div className="min-w-0 space-y-6">
            {selected && <ShelfPanel shelf={selected} />}
            <CratesColumn />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <AlertFeed />
        <ActivityFeed />
      </div>
    </>
  );
}
