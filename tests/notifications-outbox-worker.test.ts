import type { Knex } from 'knex';
import { describe, expect, it, vi } from 'vitest';
import type { EnqueueNotificationEmail } from '@skycinema/contracts';
import { HttpNotificationServiceClient } from '../services/core/src/modules/notifications/notification-client';
import {
  dispatchNextOutboxRow,
  startOutboxDispatcherWorker,
} from '../services/core/src/modules/notifications/outbox-worker';

const emailPayload: EnqueueNotificationEmail = {
  templateKey: 'verify_email',
  recipientEmail: 'customer@example.com',
  referenceType: 'user',
  referenceId: 'user-1',
  payload: {
    fullName: 'Nguyễn Văn A',
    verificationUrl: 'https://skycinema.example/verify?token=abc123',
    expiresAtIso: '2026-12-25T00:00:00.000Z',
  },
};

const jobId = '11111111-1111-4111-8111-111111111111';

interface OutboxRow {
  id: string;
  idempotency_key: string;
  template_key: EnqueueNotificationEmail['templateKey'];
  recipient_email: string;
  reference_type: 'user' | 'booking';
  reference_id: string;
  payload: Record<string, unknown>;
  attempt_count: number;
}

interface UpdateCall {
  scope: 'claim' | 'finish';
  table: string;
  where: Record<string, unknown>;
  values: Record<string, unknown>;
}

function outboxRow(overrides: Partial<OutboxRow> = {}): OutboxRow {
  return {
    id: jobId,
    idempotency_key: 'idem-verify-0001',
    template_key: 'verify_email',
    recipient_email: 'customer@example.com',
    reference_type: 'user',
    reference_id: 'user-1',
    payload: { ...emailPayload.payload },
    attempt_count: 0,
    ...overrides,
  };
}

function createFakeDatabase(rows: OutboxRow[]) {
  const updates: UpdateCall[] = [];
  const raw = vi.fn(async () => ({ rows }));

  const makeQuery = (scope: UpdateCall['scope']) => {
    return (table: string) => ({
      where: (where: Record<string, unknown>) => ({
        update: async (values: Record<string, unknown>) => {
          updates.push({ scope, table, where, values });
          return 1;
        },
      }),
    });
  };

  const trx = Object.assign(makeQuery('claim'), { raw });
  const database = Object.assign(makeQuery('finish'), {
    raw,
    transaction: vi.fn(
      async (callback: (trxArg: typeof trx) => Promise<unknown>) =>
        callback(trx),
    ),
  });

  return { database: database as unknown as Knex, updates, raw };
}

describe('HttpNotificationServiceClient', () => {
  it('rejects with NOTIFICATION_NOT_CONFIGURED when baseUrl or secret is invalid', async () => {
    const fetchFn = vi.fn();

    const missingBaseUrl = new HttpNotificationServiceClient({
      baseUrl: '',
      secret: 'a'.repeat(32),
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    await expect(
      missingBaseUrl.enqueueEmail({
        idempotencyKey: 'idem-12345678',
        payload: emailPayload,
      }),
    ).rejects.toThrow('NOTIFICATION_NOT_CONFIGURED');

    const shortSecret = new HttpNotificationServiceClient({
      baseUrl: 'https://notification.internal',
      secret: 'short-secret',
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    await expect(
      shortSecret.enqueueEmail({
        idempotencyKey: 'idem-12345678',
        payload: emailPayload,
      }),
    ).rejects.toThrow('NOTIFICATION_NOT_CONFIGURED');

    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('posts the payload with service headers and returns parsed response data', async () => {
    const responseData = {
      jobId,
      status: 'pending',
      idempotentReplay: false,
    };
    const fetchFn = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: responseData }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const client = new HttpNotificationServiceClient({
      baseUrl: 'https://notification.internal///',
      secret: 's'.repeat(32),
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    const result = await client.enqueueEmail({
      idempotencyKey: 'idem-verify-0001',
      requestId: 'req-123',
      payload: emailPayload,
    });

    expect(result).toEqual(responseData);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      'https://notification.internal/api/v1/notifications/emails',
    );
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Service-Secret': 's'.repeat(32),
      'Idempotency-Key': 'idem-verify-0001',
      'X-Caller-Service': 'core',
      'X-Request-Id': 'req-123',
    });
    expect(JSON.parse(String(init.body))).toEqual(emailPayload);
  });

  it('rejects with NOTIFICATION_HTTP_<status> on non-ok responses', async () => {
    const fetchFn = vi.fn(
      async () => new Response('unavailable', { status: 503 }),
    );
    const client = new HttpNotificationServiceClient({
      baseUrl: 'https://notification.internal',
      secret: 's'.repeat(32),
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    await expect(
      client.enqueueEmail({
        idempotencyKey: 'idem-verify-0001',
        payload: emailPayload,
      }),
    ).rejects.toThrow('NOTIFICATION_HTTP_503');
  });
});

describe('dispatchNextOutboxRow', () => {
  it('returns false when no due row exists', async () => {
    const { database, updates, raw } = createFakeDatabase([]);
    const client = { enqueueEmail: vi.fn() };
    const now = () => new Date('2026-12-24T10:00:00.000Z');

    const dispatched = await dispatchNextOutboxRow({
      database,
      client,
      now,
    });

    expect(dispatched).toBe(false);
    expect(raw).toHaveBeenCalledTimes(1);
    expect(client.enqueueEmail).not.toHaveBeenCalled();
    expect(updates).toHaveLength(0);
  });

  it('claims a pending row, sends the email, and marks it sent', async () => {
    const { database, updates } = createFakeDatabase([outboxRow()]);
    const client = { enqueueEmail: vi.fn(async () => ({ jobId })) };
    const at = new Date('2026-12-24T10:00:00.000Z');

    const dispatched = await dispatchNextOutboxRow({
      database,
      client,
      now: () => at,
    });

    expect(dispatched).toBe(true);
    expect(updates[0]).toEqual({
      scope: 'claim',
      table: 'core_notification_outbox',
      where: { id: jobId },
      values: {
        status: 'sending',
        attempt_count: 1,
        locked_until: new Date(at.getTime() + 30_000),
        updated_at: at,
      },
    });
    expect(client.enqueueEmail).toHaveBeenCalledWith({
      idempotencyKey: 'idem-verify-0001',
      requestId: expect.any(String),
      payload: {
        templateKey: 'verify_email',
        recipientEmail: 'customer@example.com',
        referenceType: 'user',
        referenceId: 'user-1',
        payload: emailPayload.payload,
      },
    });
    expect(updates[1]).toEqual({
      scope: 'finish',
      table: 'core_notification_outbox',
      where: { id: jobId },
      values: {
        status: 'sent',
        sent_at: at,
        locked_until: null,
        last_error_code: null,
        updated_at: at,
      },
    });
  });

  it('schedules a retry_wait with exponential backoff and truncated error code', async () => {
    const { database, updates } = createFakeDatabase([
      outboxRow({ attempt_count: 0 }),
    ]);
    const longError = `SMTP timeout: ${'x'.repeat(100)}`;
    const client = {
      enqueueEmail: vi.fn(async () => {
        throw new Error(longError);
      }),
    };
    const failedAt = new Date('2026-12-24T10:00:00.000Z');

    const dispatched = await dispatchNextOutboxRow({
      database,
      client,
      now: () => failedAt,
    });

    expect(dispatched).toBe(true);
    expect(updates[0]?.values.attempt_count).toBe(1);
    const retryUpdate = updates[1];
    expect(retryUpdate?.values).toEqual({
      status: 'retry_wait',
      locked_until: null,
      last_error_code: longError.slice(0, 64),
      next_attempt_at: new Date(failedAt.getTime() + 2000),
      updated_at: failedAt,
    });
    expect(String(retryUpdate?.values.last_error_code)).toHaveLength(64);
  });

  it('marks rows dead after the fifth failed attempt with capped backoff', async () => {
    const { database, updates } = createFakeDatabase([
      outboxRow({ attempt_count: 4 }),
    ]);
    const client = {
      enqueueEmail: vi.fn(async () => {
        throw new Error('SMTP timeout');
      }),
    };
    const failedAt = new Date('2026-12-24T10:00:00.000Z');

    const dispatched = await dispatchNextOutboxRow({
      database,
      client,
      now: () => failedAt,
    });

    expect(dispatched).toBe(true);
    expect(updates[0]?.values.attempt_count).toBe(5);
    expect(updates[1]?.values).toEqual({
      status: 'dead',
      locked_until: null,
      last_error_code: 'SMTP timeout',
      next_attempt_at: new Date(failedAt.getTime() + 32_000),
      updated_at: failedAt,
    });
  });
});

describe('startOutboxDispatcherWorker', () => {
  it('reports tick failures through onError and stops cleanly', async () => {
    vi.useFakeTimers();
    try {
      const error = new Error('db unavailable');
      const database = {
        transaction: vi.fn(async () => {
          throw error;
        }),
      } as unknown as Knex;
      const client = { enqueueEmail: vi.fn() };
      const onError = vi.fn();

      const handle = startOutboxDispatcherWorker({
        database,
        client,
        pollMs: 25,
        onError,
      });

      expect(database.transaction).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(25);
      expect(database.transaction).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith(error);

      await handle.stop();
      await vi.advanceTimersByTimeAsync(100);
      expect(database.transaction).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
