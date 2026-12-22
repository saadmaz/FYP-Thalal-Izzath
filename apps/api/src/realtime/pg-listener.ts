import { REALTIME_CHANNEL, RealtimeMessage } from '@fyp/shared';
import type { FastifyBaseLogger } from 'fastify';
import pg from 'pg';
import type { RealtimeHub } from './hub';

/**
 * Holds one Postgres connection that LISTENs for realtime notifications (sent by the API and,
 * later, the worker) and forwards them to the hub. Reconnects with backoff if the link drops.
 */
export class PgListener {
  private client: pg.Client | null = null;
  private stopped = false;
  private retryMs = 1000;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly connectionString: string,
    private readonly hub: RealtimeHub,
    private readonly log: FastifyBaseLogger,
  ) {}

  async start(): Promise<void> {
    this.stopped = false;
    await this.connect();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    const client = this.client;
    this.client = null;
    await client?.end().catch(() => undefined);
  }

  private async connect(): Promise<void> {
    const client = new pg.Client({ connectionString: this.connectionString });
    client.on('notification', (msg) => {
      if (msg.channel !== REALTIME_CHANNEL || !msg.payload) return;
      const parsed = RealtimeMessage.safeParse(JSON.parse(msg.payload));
      if (parsed.success) this.hub.publish(parsed.data);
      else this.log.warn({ payload: msg.payload }, 'ignored malformed realtime message');
    });
    client.on('error', (err) => {
      this.log.warn({ err }, 'realtime listener connection lost');
      this.scheduleReconnect();
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${REALTIME_CHANNEL}`);
      this.client = client;
      this.retryMs = 1000;
      this.log.info('realtime listener connected');
    } catch (err) {
      await client.end().catch(() => undefined);
      if (this.stopped) return;
      this.log.warn({ err }, 'realtime listener could not connect; retrying');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.timer) return;
    this.client = null;
    const delay = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, 30_000);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.connect();
    }, delay);
  }
}
