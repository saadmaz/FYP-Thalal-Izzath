import { RealtimeMessage } from '@fyp/shared';
import { useEffect, useRef, useState } from 'react';

export type StreamStatus = 'connecting' | 'open' | 'reconnecting';

const EVENT_TYPES = ['asset.changed', 'stock.changed', 'alert.changed'] as const;

/** Subscribes to GET /v1/realtime. EventSource reconnects by itself after a drop. */
export function useRealtime(onMessage: (message: RealtimeMessage) => void): StreamStatus {
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const handler = useRef(onMessage);
  useEffect(() => {
    handler.current = onMessage;
  });

  useEffect(() => {
    const source = new EventSource('/v1/realtime');
    source.onopen = () => setStatus('open');
    source.onerror = () => setStatus('reconnecting');
    const listener = (event: MessageEvent<string>) => {
      const parsed = RealtimeMessage.safeParse(JSON.parse(event.data));
      if (parsed.success) handler.current(parsed.data);
    };
    for (const type of EVENT_TYPES) source.addEventListener(type, listener);
    return () => source.close();
  }, []);

  return status;
}
