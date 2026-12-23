import type { RackShelf } from '@fyp/shared';
import type { Tone } from '../../lib/format';
import { shelfNote, shelfNumber, shelfTone } from './shelfTone';

/** Shelf beam colour: the rack is read at a glance by its beams, as on the real one. */
const BEAM: Record<Tone, string> = {
  green: 'bg-gradient-to-b from-emerald-400 to-emerald-600',
  amber: 'bg-gradient-to-b from-amber-300 to-amber-500',
  grey: 'bg-gradient-to-b from-slate-300 to-slate-500',
  rose: 'bg-gradient-to-b from-rose-400 to-rose-600',
  blue: 'bg-gradient-to-b from-sky-400 to-sky-600',
};

const RING: Record<Tone, string> = {
  green: 'border-emerald-500',
  amber: 'border-amber-500',
  grey: 'border-slate-400',
  rose: 'border-rose-500',
  blue: 'border-sky-500',
};

/** The physical rack, drawn top shelf first like the real one. */
export function RackVisualizer({
  shelves,
  selectedId,
  onSelect,
}: {
  shelves: RackShelf[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const topDown = [...shelves].reverse();
  return (
    <div className="mx-auto max-w-[19rem]">
      {/* Top rail */}
      <div className="rack-steel-h h-2 rounded-t-md" />
      <div className="relative flex">
        <div className="rack-steel w-2.5 shrink-0" />
        <div className="min-w-0 flex-1 bg-gradient-to-b from-slate-50 to-slate-100/80 px-1.5 pt-1.5">
          {topDown.map((shelf) => {
            const tone = shelfTone(shelf);
            const selected = shelf.id === selectedId;
            return (
              <button
                key={shelf.id}
                type="button"
                onClick={() => onSelect(shelf.id)}
                aria-pressed={selected}
                className="group mb-1.5 block w-full text-left"
              >
                <span
                  className={`flex items-center gap-3 rounded-t-lg px-2.5 py-2.5 transition-colors ${
                    selected ? 'bg-emerald-50' : 'bg-white/70 group-hover:bg-white'
                  }`}
                >
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-center leading-none shadow-card ${
                      selected
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-charcoal ring-1 ring-slate-200'
                    }`}
                  >
                    <span>
                      <span className="block text-[8px] font-bold tracking-wider opacity-60">
                        SH
                      </span>
                      <span className="text-[13px] font-bold tnum">{shelfNumber(shelf.code)}</span>
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-[13px] font-semibold ${selected ? 'text-emerald-700' : 'text-charcoal'}`}
                    >
                      {shelf.name}
                    </span>
                    <span className="block truncate text-[11px] text-slate-500">
                      {shelfNote(shelf)}
                    </span>
                  </span>
                  <span
                    className={`h-3 w-3 shrink-0 rounded-full border-[2.5px] bg-white ${RING[tone]}`}
                  />
                </span>
                <span className={`block h-1.5 rounded-b-sm shadow-sm ${BEAM[tone]}`} />
              </button>
            );
          })}
        </div>
        <div className="rack-steel w-2.5 shrink-0" />
      </div>
      {/* Base and feet */}
      <div className="rack-steel-h h-2 rounded-b-sm" />
      <div className="flex justify-between px-1">
        <span className="h-2 w-4 rounded-b bg-slate-500" />
        <span className="h-2 w-4 rounded-b bg-slate-500" />
      </div>
    </div>
  );
}
