import { migrateDatabase, testDatabaseUrl } from '@fyp/db/testing';

export default function setup() {
  const url = testDatabaseUrl();
  if (!url) {
    console.warn('[worker tests] TEST_DATABASE_URL is not set: database tests are skipped.');
    return;
  }
  migrateDatabase(url);
}
