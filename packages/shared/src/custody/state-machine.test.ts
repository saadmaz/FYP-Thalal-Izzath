import { describe, expect, it } from 'vitest';
import type { AssetStatus } from '../enums';
import {
  ALLOWED_FROM,
  applyCommand,
  availableActions,
  type AssetCommand,
  type AssetSnapshot,
} from './state-machine';
import { decideTap } from './tap';

const OWNER = 'biz-owner';
const OTHER_BIZ = 'biz-other';
const HUB = { siteId: 'site-hub', locationId: 'bay-a1' };
const DUE = new Date('2026-06-01T18:00:00Z');

const inStore: AssetSnapshot = {
  status: 'AVAILABLE',
  ownerBusinessId: OWNER,
  holderPersonId: null,
  usingBusinessId: null,
  siteId: HUB.siteId,
  locationId: HUB.locationId,
  kitId: null,
  dueBackAt: null,
};

const inUse = (over: Partial<AssetSnapshot> = {}): AssetSnapshot => ({
  ...inStore,
  status: 'IN_USE',
  holderPersonId: 'alice',
  usingBusinessId: OWNER,
  siteId: 'site-van1',
  locationId: null,
  dueBackAt: DUE,
  ...over,
});

function expectOk(snapshot: AssetSnapshot, command: AssetCommand) {
  const result = applyCommand(snapshot, command);
  if (!result.ok) throw new Error(`expected ok, got ${result.code}: ${result.message}`);
  return result;
}

function expectRejected(snapshot: AssetSnapshot, command: AssetCommand, code: string) {
  const result = applyCommand(snapshot, command);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.code).toBe(code);
}

describe('applyCommand', () => {
  it('checks out an available asset to a person, off the shelf', () => {
    const { next, event } = expectOk(inStore, {
      action: 'CHECK_OUT',
      toPersonId: 'alice',
      forBusinessId: OWNER,
      dueBackAt: DUE,
      toSiteId: 'site-van1',
    });
    expect(next).toMatchObject({
      status: 'IN_USE',
      holderPersonId: 'alice',
      usingBusinessId: OWNER,
      siteId: 'site-van1',
      locationId: null,
      dueBackAt: DUE,
    });
    expect(event).toMatchObject({
      type: 'CHECK_OUT',
      fromPersonId: null,
      toPersonId: 'alice',
      fromSiteId: HUB.siteId,
      fromLocationId: HUB.locationId,
      toSiteId: 'site-van1',
    });
  });

  it('keeps the current site when checking out without a destination', () => {
    const { next } = expectOk(inStore, {
      action: 'CHECK_OUT',
      toPersonId: 'alice',
      forBusinessId: OWNER,
      dueBackAt: DUE,
    });
    expect(next.siteId).toBe(HUB.siteId);
  });

  it('checks in an asset to a storage location and clears custody', () => {
    const { next, event } = expectOk(inUse(), { action: 'CHECK_IN', to: HUB });
    expect(next).toMatchObject({
      status: 'AVAILABLE',
      holderPersonId: null,
      usingBusinessId: null,
      dueBackAt: null,
      ...HUB,
    });
    expect(event).toMatchObject({
      fromPersonId: 'alice',
      toPersonId: null,
      toLocationId: 'bay-a1',
    });
  });

  it('keeps a faulty asset faulty when it is checked in', () => {
    const { next } = expectOk(inUse({ status: 'FAULTY' }), { action: 'CHECK_IN', to: HUB });
    expect(next.status).toBe('FAULTY');
    expect(next.holderPersonId).toBeNull();
  });

  it('hands an asset over between people, keeping the due-back time', () => {
    const { next, event } = expectOk(inUse(), { action: 'TRANSFER', toPersonId: 'bob' });
    expect(next.holderPersonId).toBe('bob');
    expect(next.dueBackAt).toEqual(DUE);
    expect(event).toMatchObject({ fromPersonId: 'alice', toPersonId: 'bob' });
  });

  it('lends across ventures with owner, user and location kept separate', () => {
    const { next } = expectOk(inStore, {
      action: 'LEND',
      toPersonId: 'carol',
      forBusinessId: OTHER_BIZ,
      dueBackAt: DUE,
      toSiteId: 'site-outlet',
    });
    expect(next.ownerBusinessId).toBe(OWNER);
    expect(next.usingBusinessId).toBe(OTHER_BIZ);
    expect(next.siteId).toBe('site-outlet');
  });

  it('returns a loan', () => {
    const { next } = expectOk(inUse({ usingBusinessId: OTHER_BIZ }), {
      action: 'RETURN_LEND',
      to: HUB,
    });
    expect(next.status).toBe('AVAILABLE');
    expect(next.usingBusinessId).toBeNull();
  });

  it('records a fault without taking custody away from the holder', () => {
    const { next } = expectOk(inUse(), { action: 'FAULT_REPORTED' });
    expect(next.status).toBe('FAULTY');
    expect(next.holderPersonId).toBe('alice');
  });

  it('runs the repair cycle: faulty → in repair → available', () => {
    const faulty = { ...inStore, status: 'FAULTY' as const };
    const repairing = expectOk(faulty, { action: 'SENT_FOR_REPAIR' }).next;
    expect(repairing.status).toBe('IN_REPAIR');
    const repaired = expectOk(repairing, { action: 'REPAIRED', to: HUB }).next;
    expect(repaired.status).toBe('AVAILABLE');
  });

  it('moves an asset in store between locations', () => {
    const { next } = expectOk(inStore, {
      action: 'MOVE_LOCATION',
      to: { siteId: HUB.siteId, locationId: 'bay-b2' },
    });
    expect(next.locationId).toBe('bay-b2');
  });

  it('retires an asset that nobody holds', () => {
    expect(expectOk(inStore, { action: 'RETIRED' }).next.status).toBe('RETIRED');
  });

  describe('rejections', () => {
    it('will not check out an asset already in use', () => {
      expectRejected(
        inUse(),
        { action: 'CHECK_OUT', toPersonId: 'bob', forBusinessId: OWNER, dueBackAt: DUE },
        'INVALID_TRANSITION',
      );
    });

    it('will not lend to the owning business', () => {
      expectRejected(
        inStore,
        { action: 'LEND', toPersonId: 'bob', forBusinessId: OWNER, dueBackAt: DUE },
        'SAME_BUSINESS',
      );
    });

    it('will not return a loan that is not a loan', () => {
      expectRejected(inUse(), { action: 'RETURN_LEND', to: HUB }, 'NOT_A_LOAN');
    });

    it('will not hand over to the current holder', () => {
      expectRejected(inUse(), { action: 'TRANSFER', toPersonId: 'alice' }, 'SAME_HOLDER');
    });

    it('will not check in something nobody holds', () => {
      expectRejected({ ...inStore, status: 'FAULTY' }, { action: 'CHECK_IN', to: HUB }, 'NOT_HELD');
    });

    it.each([
      ['SENT_FOR_REPAIR', { action: 'SENT_FOR_REPAIR' }],
      ['RETIRED', { action: 'RETIRED' }],
      ['MOVE_LOCATION', { action: 'MOVE_LOCATION', to: HUB }],
    ] as const)('will not %s while someone holds the asset', (_name, command) => {
      expectRejected(inUse({ status: 'FAULTY' }), command, 'STILL_HELD');
    });

    it('will not act on an asset inside a kit except to report a fault', () => {
      const kitted = { ...inStore, kitId: 'kit-1' };
      expectRejected(kitted, { action: 'MOVE_LOCATION', to: HUB }, 'IN_KIT');
      expect(applyCommand(kitted, { action: 'FAULT_REPORTED' }).ok).toBe(true);
    });

    it('treats RETIRED as terminal', () => {
      const retired = { ...inStore, status: 'RETIRED' as const };
      for (const command of [
        { action: 'CHECK_OUT', toPersonId: 'a', forBusinessId: OWNER, dueBackAt: DUE },
        { action: 'REPAIRED', to: HUB },
        { action: 'FAULT_REPORTED' },
        { action: 'MOVE_LOCATION', to: HUB },
      ] as const) {
        expectRejected(retired, command, 'INVALID_TRANSITION');
      }
    });
  });

  it('only allows each action from its listed statuses', () => {
    const statuses: AssetStatus[] = ['AVAILABLE', 'IN_USE', 'FAULTY', 'IN_REPAIR', 'RETIRED'];
    for (const status of statuses) {
      const snapshot = status === 'IN_USE' ? inUse() : { ...inStore, status, holderPersonId: null };
      const result = applyCommand(snapshot, { action: 'FAULT_REPORTED' });
      expect(result.ok).toBe(ALLOWED_FROM.FAULT_REPORTED.includes(status));
    }
  });
});

describe('availableActions', () => {
  it('offers check-out, lend, move, fault and retire for an asset in store', () => {
    expect(availableActions(inStore).sort()).toEqual(
      ['CHECK_OUT', 'FAULT_REPORTED', 'LEND', 'MOVE_LOCATION', 'RETIRED'].sort(),
    );
  });

  it('offers return-loan only when the asset is on loan', () => {
    expect(availableActions(inUse())).not.toContain('RETURN_LEND');
    expect(availableActions(inUse({ usingBusinessId: OTHER_BIZ }))).toContain('RETURN_LEND');
  });

  it('agrees with applyCommand for every offered action', () => {
    const snapshots = [
      inStore,
      inUse(),
      inUse({ usingBusinessId: OTHER_BIZ }),
      inUse({ status: 'FAULTY' }),
      { ...inStore, status: 'FAULTY' as const },
      { ...inStore, status: 'IN_REPAIR' as const },
    ];
    const commandFor = (action: string): AssetCommand => {
      switch (action) {
        case 'CHECK_OUT':
          return { action, toPersonId: 'zed', forBusinessId: OWNER, dueBackAt: DUE };
        case 'LEND':
          return { action, toPersonId: 'zed', forBusinessId: OTHER_BIZ, dueBackAt: DUE };
        case 'TRANSFER':
          return { action, toPersonId: 'zed' };
        case 'CHECK_IN':
        case 'RETURN_LEND':
        case 'MOVE_LOCATION':
        case 'REPAIRED':
          return { action, to: HUB };
        case 'SENT_FOR_REPAIR':
        case 'FAULT_REPORTED':
        case 'RETIRED':
          return { action };
        default:
          throw new Error(action);
      }
    };
    for (const snapshot of snapshots) {
      for (const action of availableActions(snapshot)) {
        expect(applyCommand(snapshot, commandFor(action)).ok, `${snapshot.status}/${action}`).toBe(
          true,
        );
      }
    }
  });
});

describe('decideTap', () => {
  it('checks out an available asset', () => {
    expect(decideTap(inStore, 'alice').kind).toBe('CHECK_OUT');
  });

  it('checks in when the holder taps again', () => {
    expect(decideTap(inUse(), 'alice').kind).toBe('CHECK_IN');
  });

  it('hands over when someone else taps', () => {
    expect(decideTap(inUse(), 'bob').kind).toBe('TRANSFER');
  });

  it('lets the holder return a faulty asset but nobody else take it', () => {
    expect(decideTap(inUse({ status: 'FAULTY' }), 'alice').kind).toBe('CHECK_IN');
    expect(decideTap(inUse({ status: 'FAULTY' }), 'bob').kind).toBe('REJECT');
  });

  it.each(['IN_REPAIR', 'RETIRED'] as const)('rejects taps on a %s asset', (status) => {
    expect(decideTap({ ...inStore, status }, 'alice').kind).toBe('REJECT');
  });
});

describe('kits', () => {
  const kitOut: AssetCommand = {
    action: 'KIT_OUT',
    kitId: 'kit-1',
    toPersonId: 'lead',
    forBusinessId: OTHER_BIZ,
    dueBackAt: DUE,
    toSiteId: 'site-van1',
  };

  it('sends an available asset out with the kit lead and records the kit', () => {
    const { next, event } = expectOk(inStore, kitOut);
    expect(next).toMatchObject({
      status: 'IN_USE',
      holderPersonId: 'lead',
      usingBusinessId: OTHER_BIZ,
      kitId: 'kit-1',
      siteId: 'site-van1',
      locationId: null,
    });
    expect(event).toMatchObject({
      type: 'KIT_OUT',
      toPersonId: 'lead',
      fromLocationId: HUB.locationId,
    });
  });

  it('blocks single-asset actions while out in a kit, except reporting a fault', () => {
    const out = expectOk(inStore, kitOut).next;
    expectRejected(out, { action: 'CHECK_IN', to: HUB }, 'IN_KIT');
    expectRejected(out, { action: 'TRANSFER', toPersonId: 'bob' }, 'IN_KIT');
    expect(expectOk(out, { action: 'FAULT_REPORTED' }).next).toMatchObject({
      status: 'FAULTY',
      kitId: 'kit-1',
    });
    expect(availableActions(out)).toEqual(['FAULT_REPORTED']);
  });

  it('returns with the same kit only, keeping a fault', () => {
    const out = expectOk(inStore, kitOut).next;
    expectRejected(out, { action: 'KIT_IN', kitId: 'kit-2', to: HUB }, 'NOT_IN_THIS_KIT');
    expect(expectOk(out, { action: 'KIT_IN', kitId: 'kit-1', to: HUB }).next).toEqual(inStore);
    const faulty = expectOk(out, { action: 'FAULT_REPORTED' }).next;
    expect(expectOk(faulty, { action: 'KIT_IN', kitId: 'kit-1', to: HUB }).next).toMatchObject({
      status: 'FAULTY',
      kitId: null,
      holderPersonId: null,
    });
  });

  it('cannot send an asset that is already out', () => {
    expectRejected(inUse(), kitOut, 'INVALID_TRANSITION');
  });

  it('rejects a tap on an asset that is out in a kit', () => {
    const out = expectOk(inStore, kitOut).next;
    expect(decideTap(out, 'lead')).toMatchObject({ kind: 'REJECT' });
  });

  it('never offers kit actions for a single asset', () => {
    expect(availableActions(inStore)).not.toContain('KIT_OUT');
  });
});
