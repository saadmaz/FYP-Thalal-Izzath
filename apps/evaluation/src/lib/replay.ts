import type { CustodyEvent } from '@fyp/db';
import { applyCommand, type AssetCommand, type AssetSnapshot } from '@fyp/shared';

/** Turns a recorded custody event back into the command that produced it. */
export function commandOf(e: CustodyEvent): AssetCommand | null {
  const to = e.toSiteId ? { siteId: e.toSiteId, locationId: e.toLocationId } : null;
  switch (e.type) {
    case 'CHECK_OUT':
    case 'LEND':
      return {
        action: e.type,
        toPersonId: e.toPersonId!,
        forBusinessId: e.forBusinessId!,
        dueBackAt: e.dueBackAt!,
        toSiteId: e.toSiteId,
      };
    case 'TRANSFER':
      return {
        action: 'TRANSFER',
        toPersonId: e.toPersonId!,
        forBusinessId: e.forBusinessId,
        toSiteId: e.toSiteId,
      };
    case 'KIT_OUT':
      return {
        action: 'KIT_OUT',
        kitId: e.kitId!,
        toPersonId: e.toPersonId!,
        forBusinessId: e.forBusinessId!,
        dueBackAt: e.dueBackAt!,
        toSiteId: e.toSiteId,
      };
    case 'KIT_IN':
      return to ? { action: 'KIT_IN', kitId: e.kitId!, to } : null;
    case 'CHECK_IN':
    case 'RETURN_LEND':
    case 'MOVE_LOCATION':
    case 'REPAIRED':
      return to ? { action: e.type, to } : null;
    case 'SENT_FOR_REPAIR':
      return { action: 'SENT_FOR_REPAIR', to };
    case 'FAULT_REPORTED':
    case 'RETIRED':
      return { action: e.type };
    default:
      return null;
  }
}

export const emptySnapshot = (ownerBusinessId: string): AssetSnapshot => ({
  status: 'AVAILABLE',
  ownerBusinessId,
  holderPersonId: null,
  usingBusinessId: null,
  siteId: null,
  locationId: null,
  kitId: null,
  dueBackAt: null,
});

/**
 * Rebuilds an asset's state from its event log alone. Every event must be a valid transition
 * from the state before it; the result must equal the stored projection.
 */
export function replay(ownerBusinessId: string, events: readonly CustodyEvent[]) {
  let state = emptySnapshot(ownerBusinessId);
  for (const e of events) {
    const command = commandOf(e);
    if (!command)
      return { ok: false as const, reason: `event ${e.id} (${e.type}) cannot be replayed` };
    const result = applyCommand(state, command);
    if (!result.ok) {
      return {
        ok: false as const,
        reason: `event ${e.id} (${e.type}) is not a valid transition: ${result.message}`,
      };
    }
    state = result.next;
  }
  return { ok: true as const, state };
}

const FIELDS = [
  'status',
  'holderPersonId',
  'usingBusinessId',
  'siteId',
  'locationId',
  'kitId',
] as const;

/** Field-by-field differences between a replayed state and the stored one. */
export function differences(
  replayed: AssetSnapshot,
  stored: Omit<AssetSnapshot, 'ownerBusinessId'>,
): string[] {
  const out: string[] = FIELDS.filter((f) => replayed[f] !== stored[f]).map(
    (f) => `${f}: log says ${replayed[f]}, state says ${stored[f]}`,
  );
  if ((replayed.dueBackAt?.getTime() ?? null) !== (stored.dueBackAt?.getTime() ?? null)) {
    out.push('dueBackAt differs');
  }
  return out;
}

/** Rules every stored state must satisfy, whatever led to it. */
export function invariantViolations(s: Omit<AssetSnapshot, 'ownerBusinessId'>): string[] {
  const v: string[] = [];
  if (s.status === 'IN_USE' && (!s.holderPersonId || !s.usingBusinessId)) {
    v.push('in use without a holder and a using business');
  }
  if (
    s.status === 'AVAILABLE' &&
    (s.holderPersonId || s.usingBusinessId || s.kitId || s.dueBackAt)
  ) {
    v.push('in store but still held, lent, in a kit or due back');
  }
  if (s.kitId && s.status !== 'IN_USE' && s.status !== 'FAULTY') v.push('in a kit while not out');
  return v;
}
