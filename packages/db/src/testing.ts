import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Loads the repo-root .env (if any) and returns TEST_DATABASE_URL. Tests never use DATABASE_URL. */
export function testDatabaseUrl(): string | undefined {
  try {
    process.loadEnvFile(fileURLToPath(new URL('../../../.env', import.meta.url)));
  } catch {
    // No .env file (CI): rely on the environment.
  }
  return process.env.TEST_DATABASE_URL;
}

/** Applies all migrations to the given database (used by vitest global setups). */
export function migrateDatabase(url: string): void {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}
