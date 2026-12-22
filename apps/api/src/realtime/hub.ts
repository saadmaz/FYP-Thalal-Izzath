import type { RealtimeMessage } from '@fyp/shared';

type Listener = (message: RealtimeMessage) => void;

/** Fans realtime messages out to subscribers of the same organisation. */
export class RealtimeHub {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly closers = new Set<() => void>();

  subscribe(orgId: string, listener: Listener, close?: () => void): () => void {
    let set = this.listeners.get(orgId);
    if (!set) {
      set = new Set();
      this.listeners.set(orgId, set);
    }
    set.add(listener);
    if (close) this.closers.add(close);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(orgId);
      if (close) this.closers.delete(close);
    };
  }

  publish(message: RealtimeMessage): void {
    for (const listener of this.listeners.get(message.orgId) ?? []) {
      try {
        listener(message);
      } catch {
        // One broken connection must not stop delivery to the others.
      }
    }
  }

  get subscriberCount(): number {
    let n = 0;
    for (const set of this.listeners.values()) n += set.size;
    return n;
  }

  /** Ends every open stream (on server shutdown). */
  closeAll(): void {
    for (const close of [...this.closers]) close();
    this.closers.clear();
    this.listeners.clear();
  }
}
