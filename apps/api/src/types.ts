import type { Db } from '@fyp/db';
import type { Config } from './config';
import type { Mailer } from './lib/mailer';
import type { RouteAuth, UserContext } from './plugins/session';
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
    mailer: Mailer;
  }
  interface FastifyRequest {
    reader?: ReaderContext;
    user?: UserContext;
  }
  interface FastifyContextConfig {
    /** Default 'user': see plugins/session.ts. */
    auth?: RouteAuth;
  }
}
