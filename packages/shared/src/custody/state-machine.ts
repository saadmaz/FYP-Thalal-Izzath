import type { AssetStatus } from '../enums';

/**
 * Custody state machine (HANDOFF.md §6.2). Pure: it takes the current asset state and a command,
 * and returns either the next state plus the event to record, or a rejection.
 * The API persists the result. NFC taps and web actions both go through `applyCommand`.
 */

export interface AssetSnapshot {
  status: AssetStatus;
  ownerBusinessId: string;
  holderPersonId: string | null;
  usingBusinessId: string | null;
  siteId: string | null;
  locationId: string | null;
  kitId: string | null;
  dueBackAt: Date | null;
}

export type AssetAction =
  | 'CHECK_OUT'
  | 'CHECK_IN'
  | 'TRANSFER'
  | 'LEND'
  | 'RETURN_LEND'
  | 'MOVE_LOCATION'
  | 'FAULT_REPORTED'
  | 'SENT_FOR_REPAIR'
  | 'REPAIRED'
  | 'RETIRED'
  | 'KIT_OUT'
  | 'KIT_IN';

/** Actions taken on one asset by itself. KIT_OUT and KIT_IN only happen as part of a whole kit. */
export type SingleAssetAction = Exclude<AssetAction, 'KIT_OUT' | 'KIT_IN'>;

export interface Destination {
  siteId: string;
  locationId: string | null;
}

export type AssetCommand =
  | {
      action: 'CHECK_OUT';
      toPersonId: string;
      forBusinessId: string;
      dueBackAt: Date;
      toSiteId?: string | null;
    }
  | {
      action: 'LEND';
      toPersonId: string;
      forBusinessId: string;
      dueBackAt: Date;
      toSiteId?: string | null;
    }
  | { action: 'CHECK_IN'; to: Destination }
  | { action: 'RETURN_LEND'; to: Destination }
  | {
      action: 'TRANSFER';
      toPersonId: string;
      forBusinessId?: string | null;
      toSiteId?: string | null;
    }
  | { action: 'MOVE_LOCATION'; to: Destination }
  | { action: 'FAULT_REPORTED' }
  | { action: 'SENT_FOR_REPAIR'; to?: Destination | null }
  | { action: 'REPAIRED'; to: Destination }
  | { action: 'RETIRED' }
  | {
      action: 'KIT_OUT';
      kitId: string;
      toPersonId: string;
      forBusinessId: string;
      dueBackAt: Date;
      toSiteId?: string | null;
    }
  | { action: 'KIT_IN'; kitId: string; to: Destination };

/** The custody fields of the event to append, alongside the next state. */
export interface EventFields {
  type: AssetAction;
  fromPersonId: string | null;
  toPersonId: string | null;
  fromSiteId: string | null;
  toSiteId: string | null;
  fromLocationId: string | null;
  toLocationId: string | null;
  forBusinessId: string | null;
  dueBackAt: Date | null;
}

export type RejectionCode =
  | 'INVALID_TRANSITION'
  | 'SAME_HOLDER'
  | 'SAME_BUSINESS'
  | 'NOT_A_LOAN'
  | 'STILL_HELD'
  | 'NOT_HELD'
  | 'IN_KIT'
  | 'NOT_IN_THIS_KIT';

export type TransitionResult =
  | { ok: true; next: AssetSnapshot; event: EventFields }
  | { ok: false; code: RejectionCode; message: string };

const reject = (code: RejectionCode, message: string): TransitionResult => ({
  ok: false,
  code,
  message,
});

/** Which statuses each action may start from. */
export const ALLOWED_FROM: Readonly<Record<AssetAction, readonly AssetStatus[]>> = {
  CHECK_OUT: ['AVAILABLE'],
  LEND: ['AVAILABLE'],
  CHECK_IN: ['IN_USE', 'FAULTY'],
  RETURN_LEND: ['IN_USE'],
  TRANSFER: ['IN_USE'],
  MOVE_LOCATION: ['AVAILABLE', 'FAULTY', 'IN_REPAIR'],
  FAULT_REPORTED: ['AVAILABLE', 'IN_USE'],
  SENT_FOR_REPAIR: ['FAULTY'],
  REPAIRED: ['FAULTY', 'IN_REPAIR'],
  RETIRED: ['AVAILABLE', 'FAULTY', 'IN_REPAIR'],
  KIT_OUT: ['AVAILABLE'],
  // A fault reported while out keeps the asset in the kit, so a faulty one comes back with it.
  KIT_IN: ['IN_USE', 'FAULTY'],
};

export function applyCommand(current: AssetSnapshot, command: AssetCommand): TransitionResult {
  const { action } = command;
  if (!ALLOWED_FROM[action].includes(current.status)) {
    return reject(
      'INVALID_TRANSITION',
      `Cannot ${describe(action)} an asset that is ${current.status.toLowerCase().replace('_', ' ')}.`,
    );
  }
  if (current.kitId && action !== 'FAULT_REPORTED' && action !== 'KIT_IN') {
    return reject('IN_KIT', 'This asset is out in a kit. Return it with the kit.');
  }

  const base: EventFields = {
    type: action,
    fromPersonId: current.holderPersonId,
    toPersonId: null,
    fromSiteId: current.siteId,
    toSiteId: null,
    fromLocationId: current.locationId,
    toLocationId: null,
    forBusinessId: null,
    dueBackAt: null,
  };

  switch (command.action) {
    case 'CHECK_OUT':
    case 'LEND': {
      if (command.action === 'LEND' && command.forBusinessId === current.ownerBusinessId) {
        return reject('SAME_BUSINESS', 'A loan must be to a different business than the owner.');
      }
      const siteId = command.toSiteId ?? current.siteId;
      return ok(
        {
          ...current,
          status: 'IN_USE',
          holderPersonId: command.toPersonId,
          usingBusinessId: command.forBusinessId,
          siteId,
          locationId: null,
          dueBackAt: command.dueBackAt,
        },
        {
          ...base,
          toPersonId: command.toPersonId,
          toSiteId: siteId,
          forBusinessId: command.forBusinessId,
          dueBackAt: command.dueBackAt,
        },
      );
    }

    case 'RETURN_LEND':
      if (current.usingBusinessId === current.ownerBusinessId) {
        return reject('NOT_A_LOAN', 'This asset is not on loan to another business.');
      }
      return returnToStore(current, base, command.to);

    case 'CHECK_IN':
      if (!current.holderPersonId) {
        return reject('NOT_HELD', 'Nobody holds this asset, so there is nothing to check in.');
      }
      // Returning a faulty asset keeps it FAULTY; only custody and location change.
      return returnToStore(current, base, command.to);

    case 'TRANSFER': {
      if (command.toPersonId === current.holderPersonId) {
        return reject('SAME_HOLDER', 'This person already holds the asset.');
      }
      const usingBusinessId = command.forBusinessId ?? current.usingBusinessId;
      const siteId = command.toSiteId ?? current.siteId;
      return ok(
        { ...current, holderPersonId: command.toPersonId, usingBusinessId, siteId },
        {
          ...base,
          toPersonId: command.toPersonId,
          toSiteId: siteId,
          forBusinessId: usingBusinessId,
          dueBackAt: current.dueBackAt,
        },
      );
    }

    case 'MOVE_LOCATION':
      if (current.holderPersonId) {
        return reject('STILL_HELD', 'Check the asset in before moving it.');
      }
      return ok(
        { ...current, siteId: command.to.siteId, locationId: command.to.locationId },
        { ...base, toSiteId: command.to.siteId, toLocationId: command.to.locationId },
      );

    case 'FAULT_REPORTED':
      // The holder keeps custody (and accountability) until the asset is handed back.
      return ok(
        { ...current, status: 'FAULTY' },
        {
          ...base,
          toPersonId: current.holderPersonId,
          toSiteId: current.siteId,
          toLocationId: current.locationId,
        },
      );

    case 'SENT_FOR_REPAIR': {
      if (current.holderPersonId) {
        return reject('STILL_HELD', 'Check the faulty asset in before sending it for repair.');
      }
      const to = command.to ?? { siteId: current.siteId, locationId: current.locationId };
      return ok(
        { ...current, status: 'IN_REPAIR', siteId: to.siteId, locationId: to.locationId },
        { ...base, toSiteId: to.siteId, toLocationId: to.locationId },
      );
    }

    case 'REPAIRED':
      if (current.holderPersonId) {
        return reject('STILL_HELD', 'Check the asset in before marking it repaired.');
      }
      return ok(
        {
          ...current,
          status: 'AVAILABLE',
          siteId: command.to.siteId,
          locationId: command.to.locationId,
        },
        { ...base, toSiteId: command.to.siteId, toLocationId: command.to.locationId },
      );

    case 'RETIRED':
      if (current.holderPersonId) {
        return reject('STILL_HELD', 'Check the asset in before retiring it.');
      }
      return ok({ ...current, status: 'RETIRED' }, { ...base });

    case 'KIT_OUT': {
      const siteId = command.toSiteId ?? current.siteId;
      return ok(
        {
          ...current,
          status: 'IN_USE',
          holderPersonId: command.toPersonId,
          usingBusinessId: command.forBusinessId,
          siteId,
          locationId: null,
          kitId: command.kitId,
          dueBackAt: command.dueBackAt,
        },
        {
          ...base,
          toPersonId: command.toPersonId,
          toSiteId: siteId,
          forBusinessId: command.forBusinessId,
          dueBackAt: command.dueBackAt,
        },
      );
    }

    case 'KIT_IN': {
      if (current.kitId !== command.kitId) {
        return reject('NOT_IN_THIS_KIT', 'This asset did not go out with this kit.');
      }
      const back = returnToStore(current, base, command.to);
      return back.ok ? ok({ ...back.next, kitId: null }, back.event) : back;
    }
  }
}

function returnToStore(
  current: AssetSnapshot,
  base: EventFields,
  to: Destination,
): TransitionResult {
  return ok(
    {
      ...current,
      status: current.status === 'FAULTY' ? 'FAULTY' : 'AVAILABLE',
      holderPersonId: null,
      usingBusinessId: null,
      siteId: to.siteId,
      locationId: to.locationId,
      dueBackAt: null,
    },
    { ...base, toSiteId: to.siteId, toLocationId: to.locationId },
  );
}

function ok(next: AssetSnapshot, event: EventFields): TransitionResult {
  return { ok: true, next, event };
}

const DESCRIPTIONS: Record<AssetAction, string> = {
  CHECK_OUT: 'check out',
  LEND: 'lend',
  CHECK_IN: 'check in',
  RETURN_LEND: 'return a loan of',
  TRANSFER: 'hand over',
  MOVE_LOCATION: 'move',
  FAULT_REPORTED: 'report a fault on',
  SENT_FOR_REPAIR: 'send for repair',
  REPAIRED: 'mark repaired',
  RETIRED: 'retire',
  KIT_OUT: 'send out in a kit',
  KIT_IN: 'return in a kit',
};

function describe(action: AssetAction): string {
  return DESCRIPTIONS[action];
}

/** Actions a UI may offer for an asset in this state (before checking role permissions). */
export function availableActions(current: AssetSnapshot): SingleAssetAction[] {
  return (Object.keys(ALLOWED_FROM) as AssetAction[]).filter(
    (action): action is SingleAssetAction => {
      if (action === 'KIT_OUT' || action === 'KIT_IN') return false;
      if (!ALLOWED_FROM[action].includes(current.status)) return false;
      if (current.kitId && action !== 'FAULT_REPORTED') return false;
      const held = current.holderPersonId !== null;
      switch (action) {
        case 'RETURN_LEND':
          return current.usingBusinessId !== current.ownerBusinessId;
        case 'CHECK_IN':
          return held;
        case 'MOVE_LOCATION':
        case 'SENT_FOR_REPAIR':
        case 'REPAIRED':
        case 'RETIRED':
          return !held;
        default:
          return true;
      }
    },
  );
}
