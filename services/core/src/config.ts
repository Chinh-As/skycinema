import 'dotenv/config';
import { z } from 'zod';

const optionalNonEmptyUrl = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().url().optional(),
);

export const env = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3001),
    DATABASE_URL: z.string().url(),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    CINEMAS_DEV_TOKEN: z
      .string()
      .regex(/^[A-Za-z0-9_-]{32,}$/)
      .optional(),
    LOG_LEVEL: z
      .enum(['debug', 'info', 'warn', 'error', 'silent'])
      .default('info'),
    CINEMAS_API_BASE_URL: optionalNonEmptyUrl,
    PAYMENT_CALLBACK_SECRET: z
      .string()
      .min(16)
      .default('local_dev_payment_callback_secret_only'),
  })
  .parse(process.env);
