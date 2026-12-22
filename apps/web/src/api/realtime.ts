import { RealtimeMessage } from '@fyp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { IS_DEMO } from './client';
import { keys } from './queries';

export type StreamStatus = 'connecting' | 'open' | 'reconnecting';

const EVENT_TYPES = ['asset.changed', 'stock.changed', 'kit.changed', 'alert.changed'] as const;

/** Subscribes to GET /v1/realtime. EventSource reconnects by itself after a drop. */
export function useRealtime(handlers: {
  onMessage: (message: RealtimeMessage) => void;
  /** Messages sent while disconnected are lost, so a reconnect should refetch. */
  onReconnect?: () => void;
}): StreamStatus {
  const [status, setStatus] = useState<StreamStatus>(IS_DEMO ? 'open' : 'connecting');
  const handler = useRef(handlers);
  useEffect(() => {
    handler.current = handlers;
  });

  useEffect(() => {
    if (IS_DEMO) return;
    const source = new EventSource('/v1/realtime');
    let wasOpen = false;
    source.onopen = () => {
      setStatus('open');
      if (wasOpen) handler.current.onReconnect?.();
      wasOpen = true;
    };
    source.onerror = () => setStatus('reconnecting');
    const listener = (event: MessageEvent<string>) => {
      const parsed = RealtimeMessage.safeParse(JSON.parse(event.data));
      if (parsed.success) handler.current.onMessage(parsed.data);
    };
    for (const type of EVENT_TYPES) source.addEventListener(type, listener);
    return () => source.close();
  }, []);

  return status;
}

export type ActivityItem = Extract<RealtimeMessage, { type: 'asset.changed' }> & {
  receivedAt: Date;
};

/**
 * One stream for the whole app: refetches live queries on every change and keeps the most
 * recent asset changes for the activity feed.
 */
export function useRealtimeSync(maxItems = 12) {
  const client = useQueryClient();
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const status = useRealtime({
    onMessage: (message) => {
      void client.invalidateQueries({ queryKey: keys.live });
      if (message.type === 'asset.changed') {
        setActivity((prev) => [{ ...message, receivedAt: new Date() }, ...prev].slice(0, maxItems));
      }
    },
    onReconnect: () => void client.invalidateQueries({ queryKey: keys.live }),
  });
  return { status, activity };
}
