import { z } from 'zod';

const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1).optional(),
  /** Idle time before a sign-in session expires; each request extends it. */
  SESSION_TTL_HOURS: z.coerce
    .number()
    .positive()
    .max(24 * 30)
    .default(12),
  /** SMTP server for password reset emails. Unset: emails are written to the API log instead. */
  SMTP_URL: z.string().min(1).optional(),
  MAIL_FROM: z.string().default('STTPS Equipment <no-reply@localhost>'),
  /** 32 random bytes, base64, that encrypt TOTP secrets at rest. Required in production. */
  TOTP_ENCRYPTION_KEY: z
    .string()
    .refine((k) => Buffer.from(k, 'base64').length === 32, 'Must be 32 bytes, base64.')
    .optional(),
  /** Due-back time for a tap check-out with no explicit due date. */
  DEFAULT_DUE_HOURS: z.coerce
    .number()
    .positive()
    .max(24 * 30)
    .default(12),
});

export type Config = z.infer<typeof ConfigSchema>;

const ProductionChecks = ConfigSchema.refine(
  (c) => c.NODE_ENV !== 'production' || c.TOTP_ENCRYPTION_KEY,
  {
    path: ['TOTP_ENCRYPTION_KEY'],
    message: 'Set TOTP_ENCRYPTION_KEY in production (openssl rand -base64 32).',
  },
);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ProductionChecks.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid API configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
