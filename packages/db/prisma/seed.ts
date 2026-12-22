import { createPrismaClient } from '../src/client';
import { seedDatabase } from '../src/seed/seed';

try {
  process.loadEnvFile(new URL('../../../.env', import.meta.url));
} catch {
  // No .env file: rely on the environment.
}

const db = createPrismaClient();
try {
  const summary = await seedDatabase(db);
  console.log('Seeded STTPS reference scenario:', summary);
} finally {
  await db.$disconnect();
}
