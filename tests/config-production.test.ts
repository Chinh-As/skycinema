import { describe, it, expect } from 'vitest';
import { parseEnv as parseCoreEnv } from '../services/core/src/config';
import { parseEnv as parsePaymentEnv } from '../services/payment/src/config';
import { parseEnv as parseNotificationEnv } from '../services/notification/src/config';

const strong = (label: string) => `${label}-`.padEnd(40, 'x');
const base = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
};
const hexKey = 'ab'.repeat(32);

const coreProd = {
  ...base,
  JWT_ACCESS_SECRET: strong('jwt'),
  PAYMENT_SERVICE_SECRET: strong('payment-service'),
  PAYMENT_CALLBACK_SECRET: strong('payment-callback'),
  NOTIFICATION_SERVICE_SECRET: strong('notification-service'),
  NOTIFICATION_SERVICE_TOKEN: strong('notification-token'),
  METRICS_TOKEN: strong('metrics'),
};
const paymentProd = {
  ...base,
  PAYMENT_SERVICE_SECRET: strong('payment-service'),
  PAYMENT_CALLBACK_SECRET: strong('payment-callback'),
  METRICS_TOKEN: strong('metrics'),
};
const notificationProd = {
  ...base,
  NOTIFICATION_SERVICE_SECRET: strong('notification-service'),
  NOTIFICATION_SERVICE_TOKEN: strong('notification-token'),
  METRICS_TOKEN: strong('metrics'),
  DEMO_PAYLOAD_KEY: hexKey,
};

function without<T extends Record<string, string>>(source: T, key: keyof T) {
  const copy: Record<string, string> = { ...source };
  delete copy[key as string];
  return copy;
}

describe('Core production config', () => {
  it('accepts strong secrets', () => {
    const env = parseCoreEnv(coreProd);
    expect(env.ENABLE_API_DOCS).toBe(false);
  });

  it.each([
    'JWT_ACCESS_SECRET',
    'PAYMENT_SERVICE_SECRET',
    'NOTIFICATION_SERVICE_SECRET',
    'NOTIFICATION_SERVICE_TOKEN',
    'METRICS_TOKEN',
  ] as const)('rejects missing %s', (key) => {
    expect(() => parseCoreEnv(without(coreProd, key))).toThrow(key);
  });

  it('removes the unused EMAIL_VERIFICATION_REQUIRED flag', () => {
    expect('EMAIL_VERIFICATION_REQUIRED' in parseCoreEnv(coreProd)).toBe(false);
  });

  it('rejects missing or default PAYMENT_CALLBACK_SECRET', () => {
    expect(() =>
      parseCoreEnv(without(coreProd, 'PAYMENT_CALLBACK_SECRET')),
    ).toThrow('PAYMENT_CALLBACK_SECRET');
    expect(() =>
      parseCoreEnv({
        ...coreProd,
        PAYMENT_CALLBACK_SECRET: 'local_dev_payment_callback_secret_only',
      }),
    ).toThrow('PAYMENT_CALLBACK_SECRET');
  });

  it('rejects short secrets and the built-in dev JWT secret', () => {
    expect(() =>
      parseCoreEnv({ ...coreProd, NOTIFICATION_SERVICE_SECRET: 'too-short' }),
    ).toThrow('NOTIFICATION_SERVICE_SECRET');
    expect(() =>
      parseCoreEnv({
        ...coreProd,
        JWT_ACCESS_SECRET: 'local-dev-only-jwt-secret-change-in-production',
      }),
    ).toThrow('JWT_ACCESS_SECRET');
  });

  it('does not require production secrets outside production', () => {
    const env = parseCoreEnv({ ...base, NODE_ENV: 'development' });
    expect(env.ENABLE_API_DOCS).toBe(true);
    expect(env.DB_POOL_MAX).toBe(5);
    expect(env.RATE_LIMIT_MAX).toBe(120);
  });

  it('only enables docs in production when explicitly true', () => {
    expect(
      parseCoreEnv({ ...coreProd, ENABLE_API_DOCS: 'true' }).ENABLE_API_DOCS,
    ).toBe(true);
    expect(
      parseCoreEnv({
        ...base,
        NODE_ENV: 'test',
        ENABLE_API_DOCS: 'false',
      }).ENABLE_API_DOCS,
    ).toBe(false);
  });

  it('rejects a pool max smaller than min', () => {
    expect(() =>
      parseCoreEnv({
        ...base,
        NODE_ENV: 'test',
        DB_POOL_MIN: '4',
        DB_POOL_MAX: '2',
      }),
    ).toThrow('DB_POOL_MAX');
  });
});

describe('Payment production config', () => {
  it('accepts strong secrets', () => {
    expect(parsePaymentEnv(paymentProd).ENABLE_API_DOCS).toBe(false);
  });

  it.each([
    'PAYMENT_SERVICE_SECRET',
    'PAYMENT_CALLBACK_SECRET',
    'METRICS_TOKEN',
  ] as const)('rejects missing and short %s', (key) => {
    expect(() => parsePaymentEnv(without(paymentProd, key))).toThrow(key);
    expect(() =>
      parsePaymentEnv({ ...paymentProd, [key]: 'x'.repeat(31) }),
    ).toThrow(key);
  });

  it('keeps development startup unchanged', () => {
    const env = parsePaymentEnv({ ...base, NODE_ENV: 'development' });
    expect(env.ENABLE_API_DOCS).toBe(true);
    expect(env.DB_STATEMENT_TIMEOUT_MS).toBe(5000);
  });
});

describe('MoMo Sandbox configuration', () => {
  const momo = {
    ...paymentProd,
    PAYMENT_GATEWAY: 'momo_sandbox',
    PAYMENT_SIMULATION_ENABLED: 'false',
    PAYMENT_CALLBACK_ENABLED: 'true',
    PAYMENT_CALLBACK_URL:
      'https://core.example/api/v1/internal/bookings/payment-callback',
    MOMO_PARTNER_CODE: 'test-partner',
    MOMO_ACCESS_KEY: 'test-access',
    MOMO_SECRET_KEY: 'test-secret',
    MOMO_IPN_URL: 'https://payment.example/api/v1/payments/momo/ipn',
  };
  it('keeps simulator as the default and accepts complete Sandbox config', () => {
    expect(parsePaymentEnv(paymentProd).PAYMENT_GATEWAY).toBe('simulator');
    expect(parsePaymentEnv(momo).PAYMENT_GATEWAY).toBe('momo_sandbox');
  });
  it.each([
    'MOMO_PARTNER_CODE',
    'MOMO_ACCESS_KEY',
    'MOMO_SECRET_KEY',
    'MOMO_IPN_URL',
  ] as const)('rejects missing %s', (key) => {
    expect(() => parsePaymentEnv({ ...momo, [key]: '' })).toThrow(key);
  });
  it('requires callbacks, disables simulation and enforces public HTTPS IPN path', () => {
    expect(() =>
      parsePaymentEnv({ ...momo, PAYMENT_SIMULATION_ENABLED: 'true' }),
    ).toThrow('PAYMENT_SIMULATION_ENABLED');
    expect(() =>
      parsePaymentEnv({ ...momo, PAYMENT_CALLBACK_ENABLED: 'false' }),
    ).toThrow('PAYMENT_CALLBACK_ENABLED');
    expect(() =>
      parsePaymentEnv({ ...momo, MOMO_IPN_URL: 'http://localhost:3002/wrong' }),
    ).toThrow('MOMO_IPN_URL');
    expect(() => parsePaymentEnv({ ...momo, MOMO_TIMEOUT_MS: '5000' })).toThrow(
      'MOMO_TIMEOUT_MS',
    );
  });
});

describe('Notification production config', () => {
  it('accepts strong secrets and a 64-hex payload key', () => {
    expect(parseNotificationEnv(notificationProd).ENABLE_API_DOCS).toBe(false);
  });

  it('rejects missing and short NOTIFICATION_SERVICE_SECRET', () => {
    expect(() =>
      parseNotificationEnv(
        without(notificationProd, 'NOTIFICATION_SERVICE_SECRET'),
      ),
    ).toThrow('NOTIFICATION_SERVICE_SECRET');
    expect(() =>
      parseNotificationEnv({
        ...notificationProd,
        NOTIFICATION_SERVICE_SECRET: 'short',
      }),
    ).toThrow();
  });

  it.each(['METRICS_TOKEN', 'NOTIFICATION_SERVICE_TOKEN'] as const)(
    'rejects missing and short %s',
    (key) => {
      expect(() =>
        parseNotificationEnv(without(notificationProd, key)),
      ).toThrow(key);
      expect(() =>
        parseNotificationEnv({ ...notificationProd, [key]: 'x'.repeat(31) }),
      ).toThrow(key);
    },
  );

  it('accepts NOTIFICATION_PAYLOAD_KEY alone when demo email is disabled', () => {
    const env = parseNotificationEnv({
      ...without(notificationProd, 'DEMO_PAYLOAD_KEY'),
      NOTIFICATION_PAYLOAD_KEY: hexKey,
      DEMO_EMAIL_ENABLED: 'false',
    });
    expect(env.ENABLE_API_DOCS).toBe(false);
  });

  it('accepts legacy DEMO_PAYLOAD_KEY alone', () => {
    const env = parseNotificationEnv({
      ...notificationProd,
      DEMO_EMAIL_ENABLED: 'false',
    });
    expect(env.ENABLE_API_DOCS).toBe(false);
  });

  it('rejects missing or invalid payload keys in production', () => {
    expect(() =>
      parseNotificationEnv({
        ...without(notificationProd, 'DEMO_PAYLOAD_KEY'),
        NOTIFICATION_PAYLOAD_KEY: '',
        DEMO_EMAIL_ENABLED: 'false',
      }),
    ).toThrow('NOTIFICATION_PAYLOAD_KEY');
    expect(() =>
      parseNotificationEnv({
        ...notificationProd,
        NOTIFICATION_PAYLOAD_KEY: 'abc',
      }),
    ).toThrow('NOTIFICATION_PAYLOAD_KEY');
    expect(() =>
      parseNotificationEnv({
        ...notificationProd,
        DEMO_PAYLOAD_KEY: 'abc',
      }),
    ).toThrow('NOTIFICATION_PAYLOAD_KEY');
  });

  it('keeps development startup unchanged', () => {
    const env = parseNotificationEnv({ ...base, NODE_ENV: 'development' });
    expect(env.ENABLE_API_DOCS).toBe(true);
    expect(env.DB_POOL_MIN).toBe(0);
  });
});
