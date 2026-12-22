import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

export type Db = PrismaClient;

/** Creates a Prisma client over node-postgres. Callers own its lifecycle ($disconnect). */
export function createPrismaClient(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Copy .env.example to .env or export it.');
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
