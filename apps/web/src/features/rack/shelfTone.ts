import type { RackShelf } from '@fyp/shared';
import type { Tone } from '../../lib/format';

/** Rack colour for a shelf: rose = needs attention, amber = low stock, grey = items out, green = all in. */
export function shelfTone(shelf: RackShelf): Tone {
  if (shelf.counts.attention > 0) return 'rose';
  if (shelf.counts.lowStock > 0) return 'amber';
  if (shelf.counts.out > 0) return 'grey';
  return 'green';
}

export function shelfNote(shelf: RackShelf): string {
  const { items, out, attention, lowStock } = shelf.counts;
  const parts = [`${items} items`];
  if (attention) parts.push(`${attention} need attention`);
  if (lowStock) parts.push('low stock');
  if (out) parts.push(`${out} out`);
  return parts.join(' · ');
}

/** "S06" → "06". */
export const shelfNumber = (code: string) => code.replace(/^\D+/, '');
