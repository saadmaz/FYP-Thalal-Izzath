import type { RackShelf } from '@fyp/shared';
import { TONE_DOT } from '../../components/ui';
import { shelfNote, shelfNumber, shelfTone } from './shelfTone';

/** The physical rack as a list, top shelf first like the real one. */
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
    <ul className="space-y-1">
      {topDown.map((shelf) => {
        const tone = shelfTone(shelf);
        const selected = shelf.id === selectedId;
        return (
          <li key={shelf.id}>
            <button
              type="button"
              onClick={() => onSelect(shelf.id)}
              aria-pressed={selected}
              className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
                selected ? 'bg-mint-light ring-1 ring-mint/25 ring-inset' : 'hover:bg-slate-50'
              }`}
            >
              <span
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-md font-mono text-xs font-medium tnum ${
                  selected ? 'bg-mint text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {shelfNumber(shelf.code)}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate text-sm font-medium ${selected ? 'text-mint-dark' : 'text-charcoal'}`}
                >
                  {shelf.name}
                </span>
                <span className="block truncate text-xs text-slate-500">{shelfNote(shelf)}</span>
              </span>
              <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_DOT[tone]}`} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
