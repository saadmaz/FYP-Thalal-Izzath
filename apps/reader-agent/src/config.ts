import { z } from 'zod';

const ConfigSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_URL: z.url().default('http://localhost:4000'),
    READER_API_KEY: z.string().min(8).optional(),
    /** simulator: typed or piped commands. pcsc: a USB reader such as the ACR122U. */
    READER_DRIVER: z.enum(['simulator', 'pcsc']).default('simulator'),
    /** tap: send scans to the API. enrol: only print each UID, for registering new tags and cards. */
    READER_MODE: z.enum(['tap', 'enrol']).default('tap'),
    /** A repeat read of the same UID within this many ms is the same tap. */
    READER_DEBOUNCE_MS: z.coerce.number().int().min(0).max(10_000).default(1500),
    /** LED and buzzer feedback on the reader: auto (ACR122U only), acr122u, or none. */
    READER_FEEDBACK: z.enum(['auto', 'acr122u', 'none']).default('auto'),
    /** A card session ends after this many seconds without a scan. */
    READER_SESSION_SECONDS: z.coerce.number().int().min(5).max(600).default(30),
  })
  .refine((c) => c.READER_MODE === 'enrol' || c.READER_API_KEY, {
    path: ['READER_API_KEY'],
    message: 'READER_API_KEY is required to send taps (see .env.example)',
  });

export type Config = z.infer<typeof ConfigSchema>;

/** Command-line switches, which override the environment: `--usb`, `--enrol`. */
export function argOverrides(argv: string[]): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  if (argv.includes('--usb')) env.READER_DRIVER = 'pcsc';
  if (argv.includes('--enrol')) env.READER_MODE = 'enrol';
  return env;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid reader-agent configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
