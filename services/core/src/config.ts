import 'dotenv/config';
import { z } from 'zod';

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
    CINEMAS_DEV_TOKEN: z
      .string()
      .regex(/^[A-Za-z0-9_-]{32,}$/)
      .optional(),
    LOG_LEVEL: z
      .enum(['debug', 'info', 'warn', 'error', 'silent'])
      .default('info'),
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
