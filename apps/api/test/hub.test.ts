import type { RealtimeMessage } from '@fyp/shared';
import { describe, expect, it, vi } from 'vitest';
import { RealtimeHub } from '../src/realtime/hub';

const msg = (orgId: string): RealtimeMessage => ({
  type: 'stock.changed',
  orgId,
  stockItemId: 's1',
  at: new Date().toISOString(),
});

describe('RealtimeHub', () => {
  it('delivers only to subscribers of the same organisation', () => {
    const hub = new RealtimeHub();
    const a = vi.fn();
    const b = vi.fn();
    hub.subscribe('org-a', a);
    hub.subscribe('org-b', b);
    hub.publish(msg('org-a'));
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
  });

  it('keeps delivering when one listener throws', () => {
    const hub = new RealtimeHub();
    const good = vi.fn();
    hub.subscribe('org', () => {
      throw new Error('socket gone');
    });
    hub.subscribe('org', good);
    hub.publish(msg('org'));
    expect(good).toHaveBeenCalledOnce();
  });

  it('unsubscribes and closes all streams', () => {
    const hub = new RealtimeHub();
    const close = vi.fn();
    const off = hub.subscribe('org', vi.fn());
    hub.subscribe('org', vi.fn(), close);
    expect(hub.subscriberCount).toBe(2);
    off();
    expect(hub.subscriberCount).toBe(1);
    hub.closeAll();
    expect(close).toHaveBeenCalledOnce();
    expect(hub.subscriberCount).toBe(0);
  });
});
