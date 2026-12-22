import { DEFAULT_THRESHOLDS } from '@fyp/shared';
import { validate } from 'node-cron';
import { z } from 'zod';

const cronExpression = z.string().refine(validate, 'must be a valid cron expression');

const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required (see .env.example)'),
  ALERTS_CRON: cronExpression.default('* * * * *'),
  ALERT_OVERDUE_CRITICAL_HOURS: z.coerce
    .number()
    .positive()
    .default(DEFAULT_THRESHOLDS.overdueCriticalHours),
  ALERT_FAULT_OPEN_HOURS: z.coerce
    .number()
    .nonnegative()
    .default(DEFAULT_THRESHOLDS.faultOpenHours),
  ALERT_READER_OFFLINE_MINUTES: z.coerce
    .number()
    .positive()
    .default(DEFAULT_THRESHOLDS.readerOfflineMinutes),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid worker configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

export const thresholdsOf = (c: Config) => ({
  overdueCriticalHours: c.ALERT_OVERDUE_CRITICAL_HOURS,
  faultOpenHours: c.ALERT_FAULT_OPEN_HOURS,
  readerOfflineMinutes: c.ALERT_READER_OFFLINE_MINUTES,
});
