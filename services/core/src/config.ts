import 'dotenv/config';
import { z } from 'zod';

const optionalNonEmptyUrl = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().url().optional(),
);

const DEV_FALLBACK_JWT_SECRET =
  'local-dev-only-jwt-secret-change-in-production';

const rawEnv = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3001),
    DATABASE_URL: z.string().url(),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    LOG_LEVEL: z
      .enum(['debug', 'info', 'warn', 'error', 'silent'])
      .default('info'),
    CINEMAS_API_BASE_URL: optionalNonEmptyUrl,
    PAYMENT_SIMULATION_ENABLED: z.enum(['true', 'false']).default('false'),
    PAYMENT_CALLBACK_ENABLED: z.enum(['true', 'false']).default('false'),
    PAYMENT_API_BASE_URL: optionalNonEmptyUrl,
    PAYMENT_SERVICE_SECRET: z
      .string()
      .trim()
      .min(32, 'PAYMENT_SERVICE_SECRET phải có ít nhất 32 ký tự.')
      .optional()
      .or(z.literal(''))
      .transform((v) => (v ? v : undefined)),
    PAYMENT_REQUEST_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(5000),
    LOOKUP_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(15),
    PAYMENT_CALLBACK_SECRET: z
      .string()
      .min(16)
      .default('local_dev_payment_callback_secret_only'),
    JWT_ACCESS_SECRET: z.string().min(32).optional(),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(604800),
    EMAIL_VERIFY_TTL_SECONDS: z.coerce.number().int().positive().default(86400),
    PASSWORD_RESET_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(1800),
    APP_BASE_URL: z.string().url().default('http://localhost:5173'),
    NOTIFICATION_API_URL: z.string().url().optional(),
    NOTIFICATION_SERVICE_TOKEN: z.string().min(16).optional(),
    GOOGLE_CLIENT_ID: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined)),
    GOOGLE_CLIENT_SECRET: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined)),
    GOOGLE_REDIRECT_URI: optionalNonEmptyUrl,
    GEMINI_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((value) => value || undefined),
    GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite'),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === 'production' && !val.JWT_ACCESS_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_ACCESS_SECRET'],
        message:
          'JWT_ACCESS_SECRET (tối thiểu 32 ký tự) là bắt buộc trong môi trường production',
      });
    }
  })
  .parse(process.env);

export const env = {
  ...rawEnv,
  JWT_ACCESS_SECRET: rawEnv.JWT_ACCESS_SECRET ?? DEV_FALLBACK_JWT_SECRET,
};
