import type { AssetSnapshot } from './state-machine';

/**
 * What a card-then-tag tap means (HANDOFF.md §7.1). The tap carries no explicit intent,
 * so the asset's current state decides it.
 */
export type TapDecision =
  | { kind: 'CHECK_OUT' }
  | { kind: 'CHECK_IN' }
  | { kind: 'TRANSFER' }
  | { kind: 'REJECT'; reason: string };

export function decideTap(asset: AssetSnapshot, personId: string): TapDecision {
  if (asset.kitId) {
    // Single taps can't split a kit; the whole kit is returned from the dashboard.
    return { kind: 'REJECT', reason: 'This asset is out in a kit. Return it with the kit.' };
  }
  switch (asset.status) {
    case 'AVAILABLE':
      return { kind: 'CHECK_OUT' };
    case 'IN_USE':
      return asset.holderPersonId === personId ? { kind: 'CHECK_IN' } : { kind: 'TRANSFER' };
    case 'FAULTY':
      // The holder can still hand a faulty asset back; nobody can take one out.
      return asset.holderPersonId === personId
        ? { kind: 'CHECK_IN' }
        : { kind: 'REJECT', reason: 'This asset is reported faulty and cannot be taken.' };
    case 'IN_REPAIR':
      return { kind: 'REJECT', reason: 'This asset is in repair.' };
    case 'RETIRED':
      return { kind: 'REJECT', reason: 'This asset has been retired.' };
  }
}

/** Result shown on the reader (tone/LED) and returned by POST /v1/taps. */
export type TapOutcome =
  | 'CHECKED_OUT'
  | 'CHECKED_IN'
  | 'TRANSFERRED'
  | 'INFO'
  | 'REJECTED'
  | 'UNKNOWN_CARD'
  | 'UNKNOWN_TAG';
