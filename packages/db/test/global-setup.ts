import { execFileSync } from 'node:child_process';
import { TEST_DATABASE_URL } from './env';

export default function setup() {
  if (!TEST_DATABASE_URL) {
    console.warn(
      '[db tests] TEST_DATABASE_URL is not set: database integration tests are skipped.',
    );
    return;
  }
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: new URL('..', import.meta.url),
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}
