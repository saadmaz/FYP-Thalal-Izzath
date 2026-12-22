import type { DragEvent } from 'react';

const DRAG_TYPE = 'application/x-fyp-item';

/** What can be dragged from the rack into a crate. */
export type DragItem =
  | { kind: 'asset'; id: string; name: string }
  | { kind: 'stock'; id: string; name: string; unit: string; available: number };

export function startDrag(event: DragEvent, item: DragItem) {
  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(item));
  event.dataTransfer.effectAllowed = 'copy';
}

export const isItemDrag = (event: DragEvent) => event.dataTransfer.types.includes(DRAG_TYPE);

export function readDrag(event: DragEvent): DragItem | null {
  const raw = event.dataTransfer.getData(DRAG_TYPE);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DragItem;
  } catch {
    return null;
  }
}
