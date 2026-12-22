import { useState } from 'react';
import { useRack, useReference, useSummary } from '../../api/queries';
import { Card, ErrorNote, Loading, SectionTitle } from '../../components/ui';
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
          subtitle="Click a shelf to see what it holds and where each item is now"
          actions={
            hubs.length > 1 && (
              <select
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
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
        {rack.error && <ErrorNote error={rack.error} />}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18rem_14rem_1fr]">
          <div className="space-y-6">
            <Card className="p-5">
              <div className="mb-4 flex justify-between text-xs font-bold uppercase tracking-wide text-slate-400">
                <span>{rack.data?.site.name ?? 'Physical rack'}</span>
                <span>{shelves.length} tiers</span>
              </div>
              {rack.isPending ? (
                <Loading />
              ) : (
                <RackVisualizer shelves={shelves} selectedId={selected?.id} onSelect={setShelfId} />
              )}
            </Card>
            <AlertFeed />
            <ActivityFeed />
          </div>
          <div>
            <CratesColumn />
          </div>
          {selected && <ShelfPanel shelf={selected} />}
        </div>
      </section>
    </>
  );
}
