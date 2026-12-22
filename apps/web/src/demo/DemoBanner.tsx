import { IS_DEMO } from '../api/client';

/** Shown across the top of the demo build so nobody mistakes it for the live system. */
export function DemoBanner() {
  if (!IS_DEMO) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-900">
      Demo with sample data. Sign in with any email and password; changes are not saved.
    </div>
  );
}
