import { migrateDatabase, testDatabaseUrl } from '../src/testing';

export default function setup() {
  const url = testDatabaseUrl();
  if (!url) {
    console.warn(
      '[db tests] TEST_DATABASE_URL is not set: database integration tests are skipped.',
    );
    return;
  }
  migrateDatabase(url);
}
