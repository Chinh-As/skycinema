import 'dotenv/config';
import { z } from 'zod';
export const env = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3002),
    DATABASE_URL: z.string().url(),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    PAYMENT_SERVICE_SECRET: z
      .union([z.literal(''), z.string().min(32)])
      .default(''),
    PAYMENT_FRONTEND_URL: z.string().url().default('http://localhost:8080'),
    PAYMENT_CALLBACK_ENABLED: z.enum(['true', 'false']).default('false'),
    PAYMENT_CALLBACK_URL: z.string().default(''),
    PAYMENT_CALLBACK_SECRET: z.string().default(''),
    PAYMENT_CALLBACK_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(30000)
      .default(5000),
    PAYMENT_CALLBACK_POLL_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(60000)
      .default(1000),
    PAYMENT_CALLBACK_MAX_ATTEMPTS: z.coerce
      .number()
      .int()
      .min(1)
      .max(5)
      .default(5),
    PAYMENT_SIMULATION_ENABLED: z.enum(['true', 'false']).default('false'),
    LOG_LEVEL: z
      .enum(['debug', 'info', 'warn', 'error', 'silent'])
      .default('info'),
  })
  .superRefine((value, ctx) => {
    if (value.PAYMENT_CALLBACK_ENABLED === 'true') {
      let valid = false;
      try {
        const url = new URL(value.PAYMENT_CALLBACK_URL);
        valid =
          ['http:', 'https:'].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          !url.hash &&
          !url.search &&
          url.pathname === '/api/v1/internal/bookings/payment-callback';
      } catch {
        /* invalid config */
      }
      if (!valid)
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_CALLBACK_URL'],
          message: 'Configured Core callback URL must match agreed path',
        });
      if (value.PAYMENT_CALLBACK_SECRET.length < 32)
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_CALLBACK_SECRET'],
          message: 'Callback secret must have at least 32 characters',
        });
    }
  })
  .parse(process.env);
