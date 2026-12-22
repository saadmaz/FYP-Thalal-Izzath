import type { Db } from '@fyp/db';
import type { Config } from './config';
import type { RealtimeHub } from './realtime/hub';

export interface ReaderContext {
  id: string;
  orgId: string;
  siteId: string;
  locationId: string | null;
  name: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    config: Config;
    realtime: RealtimeHub;
    /** Organisation for web routes. Resolved once, then cached. Replaced by the session in Phase 7. */
    resolveOrgId(): Promise<string>;
  }
  interface FastifyRequest {
    reader?: ReaderContext;
  }
}
