try {
  process.loadEnvFile(new URL('../../../.env', import.meta.url));
} catch {
  // No .env file (CI): rely on the environment.
}

/** Integration tests run only against TEST_DATABASE_URL, never the dev database. */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
