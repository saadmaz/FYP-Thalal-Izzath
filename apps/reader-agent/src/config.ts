import { z } from 'zod';

const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_URL: z.url().default('http://localhost:4000'),
  READER_API_KEY: z.string().min(8, 'READER_API_KEY is required (see .env.example)'),
  READER_DRIVER: z.enum(['simulator']).default('simulator'),
  /** A card session ends after this many seconds without a scan. */
  READER_SESSION_SECONDS: z.coerce.number().int().min(5).max(600).default(30),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid reader-agent configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
