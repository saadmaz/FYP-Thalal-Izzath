import { testDatabaseUrl } from '../src/testing';

/** Integration tests run only against TEST_DATABASE_URL, never the dev database. */
export const TEST_DATABASE_URL = testDatabaseUrl();
