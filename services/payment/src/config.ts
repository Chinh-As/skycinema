import 'dotenv/config';
import { z } from 'zod';
const optionalBooleanFlag = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.enum(['true', 'false']).optional(),
);

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3002),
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
    PAYMENT_SERVICE_SECRET: z
      .union([z.literal(''), z.string().min(32)])
      .default(''),
    PAYMENT_FRONTEND_URL: z.string().url().default('http://localhost:8080'),
    PAYMENT_CALLBACK_ENABLED: z.enum(['true', 'false']).default('false'),
    PAYMENT_CALLBACK_URL: z.string().default(''),
    PAYMENT_REFUND_CALLBACK_URL: z.string().default(''),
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
    PAYMENT_GATEWAY: z.enum(['simulator', 'momo_sandbox']).default('simulator'),
    MOMO_PARTNER_CODE: z.string().trim().default(''),
    MOMO_ACCESS_KEY: z.string().trim().default(''),
    MOMO_SECRET_KEY: z.string().trim().default(''),
    MOMO_IPN_URL: z.string().trim().default(''),
    MOMO_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(30000)
      .max(60000)
      .default(30000),
    LOG_LEVEL: z
      .enum(['debug', 'info', 'warn', 'error', 'silent'])
      .default('info'),
  })
  .superRefine((value, ctx) => {
    if (
      [
        value.MOMO_PARTNER_CODE,
        value.MOMO_ACCESS_KEY,
        value.MOMO_SECRET_KEY,
        value.MOMO_IPN_URL,
      ].some(Boolean)
    ) {
      for (const key of [
        'MOMO_PARTNER_CODE',
        'MOMO_ACCESS_KEY',
        'MOMO_SECRET_KEY',
        'MOMO_IPN_URL',
      ] as const) {
        if (!value[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'Cần cấu hình đầy đủ MoMo để xử lý giao dịch tồn đọng.',
          });
      }
    }
    if (value.PAYMENT_GATEWAY === 'momo_sandbox') {
      for (const key of [
        'MOMO_PARTNER_CODE',
        'MOMO_ACCESS_KEY',
        'MOMO_SECRET_KEY',
      ] as const) {
        if (!value[key])
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} là bắt buộc khi dùng MoMo Sandbox`,
          });
      }
      if (value.PAYMENT_SIMULATION_ENABLED !== 'false')
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_SIMULATION_ENABLED'],
          message: 'Tắt mô phỏng khi dùng MoMo Sandbox',
        });
      if (value.PAYMENT_CALLBACK_ENABLED !== 'true')
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_CALLBACK_ENABLED'],
          message: 'Bật callback về Core khi dùng MoMo Sandbox',
        });
    }
    if (value.MOMO_IPN_URL || value.PAYMENT_GATEWAY === 'momo_sandbox') {
      let valid = false;
      try {
        const url = new URL(value.MOMO_IPN_URL);
        valid =
          url.protocol === 'https:' &&
          !url.username &&
          !url.password &&
          !url.search &&
          !url.hash &&
          url.pathname === '/api/v1/payments/momo/ipn';
      } catch {
        /* invalid URL */
      }
      if (!valid)
        ctx.addIssue({
          code: 'custom',
          path: ['MOMO_IPN_URL'],
          message:
            'IPN cần URL HTTPS public với path /api/v1/payments/momo/ipn',
        });
    }
    if (value.DB_POOL_MAX < value.DB_POOL_MIN)
      ctx.addIssue({
        code: 'custom',
        path: ['DB_POOL_MAX'],
        message: 'DB_POOL_MAX phải lớn hơn hoặc bằng DB_POOL_MIN',
      });
    if (value.NODE_ENV === 'production') {
      for (const key of [
        'PAYMENT_SERVICE_SECRET',
        'PAYMENT_CALLBACK_SECRET',
        'METRICS_TOKEN',
      ] as const) {
        if (value[key].length < 32)
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} (tối thiểu 32 ký tự) là bắt buộc trong môi trường production`,
          });
      }
    }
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
      const refundCallbackUrl =
        value.PAYMENT_REFUND_CALLBACK_URL ||
        value.PAYMENT_CALLBACK_URL.replace(
          /payment-callback$/,
          'refund-callback',
        );
      let refundValid = false;
      try {
        const url = new URL(refundCallbackUrl);
        refundValid =
          ['http:', 'https:'].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          !url.hash &&
          !url.search &&
          url.pathname === '/api/v1/internal/bookings/refund-callback';
      } catch {
        /* invalid config */
      }
      if (!refundValid)
        ctx.addIssue({
          code: 'custom',
          path: ['PAYMENT_REFUND_CALLBACK_URL'],
          message: 'Configured Core refund callback URL must match agreed path',
        });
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
