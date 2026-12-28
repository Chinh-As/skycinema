import {
  serviceAuthFields,
  validateServiceAuthConfig,
} from '@skycinema/service-kit';
import 'dotenv/config';
import { z } from 'zod';
const optionalBooleanFlag = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.enum(['true', 'false']).optional(),
);

const envSchema = z
  .object({
    ...serviceAuthFields,
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3003),
    DATABASE_URL: z.string().url(),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    ENABLE_API_DOCS: optionalBooleanFlag,
    DB_POOL_MIN: z.coerce.number().int().min(0).default(0),
    DB_POOL_MAX: z.coerce.number().int().min(1).default(5),
    DB_ACQUIRE_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
    DB_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
    DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
    REDIS_URL: z.preprocess(
      (value) =>
        typeof value === 'string' && value.trim() === '' ? undefined : value,
      z.string().url().optional(),
    ),
    METRICS_TOKEN: z.union([z.literal(''), z.string().min(32)]).default(''),
    NOTIFICATION_SERVICE_SECRET: z
      .union([z.literal(''), z.string().min(32)])
      .default(''),
    DEMO_EMAIL_ENABLED: z.enum(['true', 'false']).default('false'),
    DEMO_EMAIL_API_KEY: z.string().default(''),
    DEMO_PAYLOAD_KEY: z.string().default(''),
    NOTIFICATION_SERVICE_TOKEN: z.string().default(''),
    NOTIFICATION_PAYLOAD_KEY: z.string().default(''),
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_FROM: z.string().email().default('no-reply@skycinema.test'),
    SMTP_USER: z.string().trim().default(''),
    SMTP_PASSWORD: z.string().default(''),
    LOG_LEVEL: z
      .enum(['debug', 'info', 'warn', 'error', 'silent'])
      .default('info'),
  })
  .superRefine((value, ctx) => {
    validateServiceAuthConfig(value, ctx, false);
    if (Boolean(value.SMTP_USER) !== Boolean(value.SMTP_PASSWORD)) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_USER'],
        message: 'SMTP_USER và SMTP_PASSWORD phải được cấu hình cùng nhau',
      });
    }
    if (value.DB_POOL_MAX < value.DB_POOL_MIN)
      ctx.addIssue({
        code: 'custom',
        path: ['DB_POOL_MAX'],
        message: 'DB_POOL_MAX phải lớn hơn hoặc bằng DB_POOL_MIN',
      });
    if (value.NODE_ENV === 'production') {
      if (value.NOTIFICATION_SERVICE_SECRET.length < 32)
        ctx.addIssue({
          code: 'custom',
          path: ['NOTIFICATION_SERVICE_SECRET'],
          message:
            'NOTIFICATION_SERVICE_SECRET (tối thiểu 32 ký tự) là bắt buộc trong môi trường production',
        });
      const payloadKey =
        value.NOTIFICATION_PAYLOAD_KEY || value.DEMO_PAYLOAD_KEY;
      if (!/^[a-f0-9]{64}$/i.test(payloadKey))
        ctx.addIssue({
          code: 'custom',
          path: ['NOTIFICATION_PAYLOAD_KEY'],
          message: 'Payload key requires 32 bytes in hex in production',
        });
      if (value.METRICS_TOKEN.length < 32)
        ctx.addIssue({
          code: 'custom',
          path: ['METRICS_TOKEN'],
          message:
            'METRICS_TOKEN (tối thiểu 32 ký tự) là bắt buộc trong môi trường production',
        });
      if (value.NOTIFICATION_SERVICE_TOKEN.length < 32)
        ctx.addIssue({
          code: 'custom',
          path: ['NOTIFICATION_SERVICE_TOKEN'],
          message:
            'NOTIFICATION_SERVICE_TOKEN (tối thiểu 32 ký tự) là bắt buộc trong môi trường production',
        });
    }
    if (value.DEMO_EMAIL_ENABLED === 'true') {
      if (value.DEMO_EMAIL_API_KEY.length < 32)
        ctx.addIssue({
          code: 'custom',
          path: ['DEMO_EMAIL_API_KEY'],
          message: 'Demo API key requires at least 32 characters',
        });
      if (!/^[a-f0-9]{64}$/i.test(value.DEMO_PAYLOAD_KEY))
        ctx.addIssue({
          code: 'custom',
          path: ['DEMO_PAYLOAD_KEY'],
          message: 'Payload key requires 32 bytes in hex',
        });
      if (
        !['localhost', '127.0.0.1', 'mailpit', '::1'].includes(value.SMTP_HOST)
      )
        ctx.addIssue({
          code: 'custom',
          path: ['SMTP_HOST'],
          message: 'Demo supports local Mailpit only',
        });
    }
    if (value.NOTIFICATION_SERVICE_TOKEN.length > 0) {
      if (value.NOTIFICATION_SERVICE_TOKEN.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['NOTIFICATION_SERVICE_TOKEN'],
          message: 'Notification service token requires at least 32 characters',
        });
      }
      const payloadKey =
        value.NOTIFICATION_PAYLOAD_KEY || value.DEMO_PAYLOAD_KEY;
      if (!/^[a-f0-9]{64}$/i.test(payloadKey)) {
        ctx.addIssue({
          code: 'custom',
          path: ['NOTIFICATION_PAYLOAD_KEY'],
          message: 'Payload key requires 32 bytes in hex',
        });
      }
    }
  })
  .transform((value) => ({
    ...value,
    ENABLE_API_DOCS:
      value.ENABLE_API_DOCS === undefined
        ? value.NODE_ENV !== 'production'
        : value.ENABLE_API_DOCS === 'true',
  }));

export function parseEnv(source: NodeJS.ProcessEnv) {
  return envSchema.parse(source);
}

export const env = parseEnv(process.env);
