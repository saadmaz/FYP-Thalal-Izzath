import { defineConfig } from 'prisma/config';

// Prisma 7 no longer reads .env itself. Load the repo-root .env when present; real env vars win.
try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch {
  // No .env file (e.g. CI): rely on the environment.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Not env(): `prisma generate` must work without a database URL.
    url: process.env.DATABASE_URL ?? '',
  },
});
