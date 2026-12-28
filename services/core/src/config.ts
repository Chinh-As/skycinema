import {
  serviceAuthFields,
  validateServiceAuthConfig,
} from '@skycinema/service-kit';
import 'dotenv/config';
import { z } from 'zod';

const optionalNonEmptyUrl = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().url().optional(),
);

const optionalBooleanFlag = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.enum(['true', 'false']).optional(),
);

const optionalPositiveInt = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.coerce.number().int().positive().optional(),
);

const optionalSecret = (name: string) =>
  z
    .string()
    .trim()
    .min(32, `${name} phải có ít nhất 32 ký tự.`)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v ? v : undefined));

const DEV_FALLBACK_JWT_SECRET =
  'local-dev-only-jwt-secret-change-in-production';
const DEV_FALLBACK_PAYMENT_CALLBACK_SECRET =
  'local_dev_payment_callback_secret_only';

const envSchema = z
  .object({
    ...serviceAuthFields,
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
    ENABLE_API_DOCS: optionalBooleanFlag,
    DB_POOL_MIN: z.coerce.number().int().min(0).default(0),
    DB_POOL_MAX: z.coerce.number().int().min(1).default(5),
    DB_ACQUIRE_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
    DB_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
    DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
    AUTH_RATE_LIMIT_MAX: optionalPositiveInt,
    REDIS_URL: optionalNonEmptyUrl,
    METRICS_TOKEN: optionalSecret('METRICS_TOKEN'),
    CINEMAS_API_BASE_URL: optionalNonEmptyUrl,
    PAYMENT_API_BASE_URL: optionalNonEmptyUrl,
    PAYMENT_SIMULATION_ENABLED: optionalBooleanFlag,
    PAYMENT_CALLBACK_ENABLED: optionalBooleanFlag,
    PAYMENT_SERVICE_SECRET: optionalSecret('PAYMENT_SERVICE_SECRET'),
    NOTIFICATION_API_BASE_URL: optionalNonEmptyUrl,
    NOTIFICATION_SERVICE_SECRET: optionalSecret('NOTIFICATION_SERVICE_SECRET'),
    PAYMENT_REQUEST_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(5000),
    LOOKUP_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(15),
    PAYMENT_CALLBACK_SECRET: z
      .string()
      .min(16)
      .default(DEV_FALLBACK_PAYMENT_CALLBACK_SECRET),
    JWT_ACCESS_SECRET: z.string().min(32).optional(),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(7 * 24 * 60 * 60),
    APP_PUBLIC_URL: z.string().url().default('http://localhost:5173'),
    EMAIL_VERIFY_TTL_SECONDS: z.coerce.number().int().positive().default(86400),
    PASSWORD_RESET_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(1800),
    APP_BASE_URL: z.string().url().default('http://localhost:5173'),
    NOTIFICATION_API_URL: optionalNonEmptyUrl,
    NOTIFICATION_SERVICE_TOKEN: optionalSecret('NOTIFICATION_SERVICE_TOKEN'),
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
    validateServiceAuthConfig(val, ctx, true);
    if (val.DB_POOL_MAX < val.DB_POOL_MIN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DB_POOL_MAX'],
        message: 'DB_POOL_MAX phải lớn hơn hoặc bằng DB_POOL_MIN',
      });
    }
    if (val.NODE_ENV !== 'production') return;
    const requireStrong = (
      path: string,
      value: string | undefined,
      forbidden: string[] = [],
    ) => {
      if (!value || value.length < 32 || forbidden.includes(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [path],
          message: `${path} (tối thiểu 32 ký tự, không dùng giá trị mặc định) là bắt buộc trong môi trường production`,
        });
      }
    };
    requireStrong('JWT_ACCESS_SECRET', val.JWT_ACCESS_SECRET, [
      DEV_FALLBACK_JWT_SECRET,
    ]);
    requireStrong('PAYMENT_SERVICE_SECRET', val.PAYMENT_SERVICE_SECRET);
    requireStrong(
      'NOTIFICATION_SERVICE_SECRET',
      val.NOTIFICATION_SERVICE_SECRET,
    );
    requireStrong('PAYMENT_CALLBACK_SECRET', val.PAYMENT_CALLBACK_SECRET, [
      DEV_FALLBACK_PAYMENT_CALLBACK_SECRET,
    ]);
    requireStrong('METRICS_TOKEN', val.METRICS_TOKEN);
    requireStrong('NOTIFICATION_SERVICE_TOKEN', val.NOTIFICATION_SERVICE_TOKEN);
  })
  .transform((val) => ({
    ...val,
    ENABLE_API_DOCS:
      val.ENABLE_API_DOCS === undefined
        ? val.NODE_ENV !== 'production'
        : val.ENABLE_API_DOCS === 'true',
    JWT_ACCESS_SECRET: val.JWT_ACCESS_SECRET ?? DEV_FALLBACK_JWT_SECRET,
  }));

export function parseEnv(source: NodeJS.ProcessEnv) {
  return envSchema.parse(source);
}

export const env = parseEnv(process.env);
