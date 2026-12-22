import type { RackShelf } from '@fyp/shared';
import { TONE_DOT } from '../../components/ui';
import { shelfNote, shelfNumber, shelfTone } from './shelfTone';

const BAR: Record<string, string> = {
  green: 'bg-mint',
  amber: 'bg-amber-400',
  grey: 'bg-slate-400',
  rose: 'bg-rose-500',
  blue: 'bg-blue-500',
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
    <div className="rounded-sm border-x-[6px] border-t-[6px] border-slate-300 bg-slate-50 px-2 pt-2">
      {topDown.map((shelf) => {
        const tone = shelfTone(shelf);
        const selected = shelf.id === selectedId;
        return (
          <button
            key={shelf.id}
            type="button"
            onClick={() => onSelect(shelf.id)}
            aria-pressed={selected}
            className={`mb-2 block w-full text-left transition ${selected ? 'bg-mint-light' : 'hover:bg-white'}`}
          >
            <div className="flex items-center gap-3 px-2 py-3">
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-center leading-none ${
                  selected ? 'bg-mint text-white' : 'bg-slate-200 text-charcoal'
                }`}
              >
                <span>
                  <span className="block text-[8px] font-bold opacity-70">SH</span>
                  <span className="text-sm font-extrabold">{shelfNumber(shelf.code)}</span>
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate text-sm font-bold ${selected ? 'text-mint-dark' : 'text-charcoal'}`}
                >
                  {shelf.name}
                </span>
                <span className="block truncate text-[11px] text-slate-400">
                  {shelfNote(shelf)}
                </span>
              </span>
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${TONE_DOT[tone]}`} />
            </div>
            <span className={`block h-1.5 ${BAR[tone]}`} />
          </button>
        );
      })}
      <div className="-mx-2 h-2 bg-slate-400" />
    </div>
  );
}
