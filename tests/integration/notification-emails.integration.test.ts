import { randomUUID } from 'node:crypto';
import knex, { type Knex } from 'knex';
import nodemailer from 'nodemailer';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createNotificationEmailsRouter } from '../../services/notification/src/modules/emails/routes';
import {
  createNotificationEmailService,
  createNotificationMailer,
  type NotificationMailer,
} from '../../services/notification/src/modules/emails/service';
import { sealPayload } from '../../services/notification/src/modules/demo-email/security';
import { PAYMENT_LOG_REDACT_PATHS } from '../../services/payment/src/logging';
import { renderNotificationEmail } from '../../services/notification/src/modules/emails/templates';
import express from 'express';

const pgUrl = process.env.NOTIFICATION_TEST_DATABASE_URL?.trim();
const requirePg = process.env.REQUIRE_PG_TESTS === '1';
const TEST_SECRET = 'test-notification-service-secret-32chars!';
const TEST_PAYLOAD_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('Notification email templates (T032)', () => {
  it('renders booking_ticket with inline QR PNG and payment_refund_required', async () => {
    const ticket = await renderNotificationEmail({
      templateKey: 'booking_ticket',
      recipientEmail: 'khach@skycinema.vn',
      referenceType: 'booking',
      referenceId: 'b-1',
      payload: {
        bookingCode: 'SKC-20261220-ABCDEFGH',
        movieTitle: 'Đào, Phở và Piano',
        cinemaName: 'SkyCinema Nguyễn Trãi',
        roomName: 'Phòng 01',
        startsAtIso: '2026-12-20T19:30:00+07:00',
        seats: ['A1', 'A2'],
        combos: [{ name: 'Combo Solo', quantity: 1 }],
        totalVnd: 229_000,
        qrContent: '{"v":1,"ticketCode":"TKT-123"}',
      },
    });
    expect(ticket.subject).toContain('SKC-20261220-ABCDEFGH');
    expect(ticket.attachments).toHaveLength(1);
    expect(ticket.attachments?.[0]?.contentType).toBe('image/png');
    expect(
      ticket.attachments?.[0]?.content.subarray(0, 4).toString('hex'),
    ).toBe('89504e47');

    const refund = await renderNotificationEmail({
      templateKey: 'payment_refund_required',
      recipientEmail: 'khach@skycinema.vn',
      referenceType: 'booking',
      referenceId: 'b-2',
      payload: {
        bookingCode: 'SKC-20261220-LATEPAY1',
        refundAmountVnd: 150_000,
        refundStatus: 'required',
      },
    });
    expect(refund.subject).toContain('hoàn tiền');
    expect(refund.html).toContain('150.000');
  });
});

describe('Notification email worker lease fencing (unit)', () => {
  type FakeRow = Record<string, unknown>;

  function createFakeNotificationDb(input: {
    jobs: FakeRow[];
    attempts?: FakeRow[];
    loseFinalLease?: boolean;
  }) {
    const jobs = input.jobs.map((row) => ({ ...row }));
    const attempts = (input.attempts ?? []).map((row) => ({ ...row }));
    const claimSql: string[] = [];

    const tableRows = (table: string) => {
      if (table === 'notification_jobs') return jobs;
      if (table === 'notification_attempts') return attempts;
      throw new Error(`Unexpected table: ${table}`);
    };

    const matches = (row: FakeRow, condition: FakeRow) =>
      Object.entries(condition).every(([key, value]) => row[key] === value);

    const makeQuery = (table: string) => {
      let condition: FakeRow = {};
      return {
        where(next: FakeRow) {
          condition = { ...condition, ...next };
          return this;
        },
        async insert(row: FakeRow) {
          tableRows(table).push({ ...row });
          return [row.id];
        },
        update(patch: FakeRow) {
          const isFencedJobUpdate =
            table === 'notification_jobs' &&
            condition.lease_token !== undefined &&
            condition.status === 'sending';
          const updated: FakeRow[] = [];
          if (!(isFencedJobUpdate && input.loseFinalLease)) {
            for (const row of tableRows(table)) {
              if (!matches(row, condition)) continue;
              Object.assign(row, patch);
              updated.push(row);
            }
          }
          return {
            returning: async (column: string) => {
              expect(column).toBe('id');
              return updated.map((row) => ({ id: row.id }));
            },
            then: (
              resolve: (value: { updated: number }) => unknown,
              reject: (reason: unknown) => unknown,
            ) =>
              Promise.resolve({ updated: updated.length }).then(
                resolve,
                reject,
              ),
          };
        },
      };
    };

    const trx = ((table: string) => makeQuery(table)) as unknown as {
      (table: string): ReturnType<typeof makeQuery>;
      raw: (sql: string, bindings: unknown[]) => Promise<{ rows: FakeRow[] }>;
    };
    trx.raw = async (sql, bindings) => {
      claimSql.push(sql);
      const at = bindings[0] as Date;
      const due = jobs
        .filter((row) => row.dispatch_mode === 'async')
        .filter((row) => {
          const nextAttemptAt =
            row.next_attempt_at instanceof Date
              ? row.next_attempt_at
              : row.next_attempt_at
                ? new Date(String(row.next_attempt_at))
                : null;
          const lockedUntil =
            row.locked_until instanceof Date
              ? row.locked_until
              : row.locked_until
                ? new Date(String(row.locked_until))
                : null;
          const retryDue =
            (row.status === 'pending' || row.status === 'retry_wait') &&
            nextAttemptAt !== null &&
            nextAttemptAt <= at;
          const leaseExpired =
            row.status === 'sending' &&
            lockedUntil !== null &&
            lockedUntil <= at;
          return retryDue || leaseExpired;
        })
        .sort((a, b) => {
          const aTime = new Date(
            String(a.next_attempt_at ?? a.locked_until ?? a.created_at),
          ).getTime();
          const bTime = new Date(
            String(b.next_attempt_at ?? b.locked_until ?? b.created_at),
          ).getTime();
          return aTime - bTime;
        });
      return { rows: due.slice(0, 1).map((row) => ({ ...row })) };
    };

    const database = {
      transaction: async <T>(callback: (trx: typeof trx) => Promise<T>) =>
        callback(trx),
    } as unknown as Knex;

    return { database, jobs, attempts, claimSql };
  }

  it('scopes claims to dispatch_mode async and ignores stalled sync jobs', async () => {
    const stale = new Date(Date.now() - 60_000);
    const mailer: NotificationMailer = {
      send: vi.fn(async () => 'unused-message-id'),
    };
    const { database, jobs, attempts, claimSql } = createFakeNotificationDb({
      jobs: [
        {
          id: 'sync-auth',
          dispatch_mode: 'sync',
          template_key: 'verify_email',
          status: 'sending',
          recipient_email: 'auth@skycinema.vn',
          template_data_encrypted: null,
          attempt_count: 1,
          max_attempts: 1,
          locked_until: stale,
          next_attempt_at: null,
          created_at: stale,
        },
        {
          id: 'sync-demo',
          dispatch_mode: 'sync',
          template_key: 'demo',
          status: 'sending',
          recipient_email: 'demo@skycinema.vn',
          template_data_encrypted: null,
          attempt_count: 1,
          max_attempts: 1,
          locked_until: stale,
          next_attempt_at: null,
          created_at: stale,
        },
      ],
    });
    const worker = createNotificationEmailService({
      database,
      encryptionKey: TEST_PAYLOAD_KEY,
      mailer,
    });

    expect(await worker.processNextDueJob()).toBe(false);
    expect(claimSql[0]).toContain("dispatch_mode = 'async'");
    expect(mailer.send).not.toHaveBeenCalled();
    expect(attempts).toHaveLength(0);
    for (const job of jobs) {
      expect(job.status).toBe('sending');
      expect(job.attempt_count).toBe(1);
    }
  });

  it('exhausts a stale sending job at max_attempts without calling the mailer', async () => {
    const stale = new Date(Date.now() - 60_000);
    const mailer: NotificationMailer = {
      send: vi.fn(async () => 'unused-message-id'),
    };
    const { database, jobs, attempts } = createFakeNotificationDb({
      jobs: [
        {
          id: 'exhausted-job',
          dispatch_mode: 'async',
          template_key: 'verify_email',
          status: 'sending',
          recipient_email: 'exhausted@skycinema.vn',
          template_data_encrypted: 'sealed-payload',
          payload_key_version: 1,
          attempt_count: 3,
          max_attempts: 3,
          locked_until: stale,
          next_attempt_at: stale,
          created_at: stale,
        },
      ],
      attempts: [
        {
          id: 'expired-attempt',
          job_id: 'exhausted-job',
          attempt_no: 3,
          status: 'sending',
          started_at: stale,
          lease_token: null,
        },
      ],
    });
    const worker = createNotificationEmailService({
      database,
      encryptionKey: TEST_PAYLOAD_KEY,
      mailer,
    });

    expect(await worker.processNextDueJob()).toBe(true);
    expect(mailer.send).not.toHaveBeenCalled();
    expect(jobs[0]?.status).toBe('failed');
    expect(jobs[0]?.last_error_code).toBe('RETRY_EXHAUSTED');
    expect(jobs[0]?.template_data_encrypted).toBeNull();
    expect(jobs[0]?.payload_key_version).toBeNull();
    expect(attempts[0]?.status).toBe('unknown');
    expect(attempts[0]?.error_code).toBe('LEASE_EXPIRED');
    expect(attempts[0]?.finished_at).toBeInstanceOf(Date);
  });

  it('does not update notification_attempts when the fenced job update loses its lease', async () => {
    const stale = new Date(Date.now() - 60_000);
    const payload = {
      templateKey: 'verify_email',
      recipientEmail: 'lease@skycinema.vn',
      referenceType: 'user',
      referenceId: 'user-1',
      payload: {
        fullName: 'Lease User',
        verificationUrl: 'https://skycinema.vn/verify-email?token=abc',
        expiresAtIso: '2026-12-21T10:00:00+07:00',
      },
    };
    const mailer: NotificationMailer = {
      send: vi.fn(async () => 'late-message-id'),
    };
    const { database, jobs, attempts } = createFakeNotificationDb({
      jobs: [
        {
          id: 'lease-lost-job',
          dispatch_mode: 'async',
          template_key: 'verify_email',
          status: 'pending',
          recipient_email: 'lease@skycinema.vn',
          template_data_encrypted: sealPayload(payload, TEST_PAYLOAD_KEY),
          payload_key_version: 1,
          attempt_count: 0,
          max_attempts: 3,
          locked_until: null,
          next_attempt_at: stale,
          created_at: stale,
        },
      ],
      loseFinalLease: true,
    });
    const worker = createNotificationEmailService({
      database,
      encryptionKey: TEST_PAYLOAD_KEY,
      mailer,
    });

    expect(await worker.processNextDueJob()).toBe(true);
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect(jobs[0]?.status).toBe('sending');
    expect(jobs[0]?.lease_token).toBeTypeOf('string');
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.status).toBe('sending');
    expect(attempts[0]?.lease_token).toBe(jobs[0]?.lease_token);
    expect(attempts[0]?.finished_at).toBeUndefined();
  });
});

describe('Notification email mailer TLS and log redaction', () => {
  it('configures SMTP TLS flags for local Mailpit and remote relays', () => {
    const spy = vi
      .spyOn(nodemailer, 'createTransport')
      .mockReturnValue({} as ReturnType<typeof nodemailer.createTransport>);
    try {
      createNotificationMailer({
        host: 'mailpit',
        port: 1025,
        from: 'no-reply@skycinema.test',
      });
      createNotificationMailer({
        host: 'smtp.resend.com',
        port: 587,
        from: 'no-reply@skycinema.test',
      });
      createNotificationMailer({
        host: 'smtp.resend.com',
        port: 465,
        from: 'no-reply@skycinema.test',
      });

      expect(spy).toHaveBeenCalledTimes(3);
      expect(spy.mock.calls[0]?.[0]).toMatchObject({
        host: 'mailpit',
        port: 1025,
        secure: false,
        ignoreTLS: true,
        requireTLS: false,
      });
      expect(spy.mock.calls[1]?.[0]).toMatchObject({
        host: 'smtp.resend.com',
        port: 587,
        secure: false,
        ignoreTLS: false,
        requireTLS: true,
      });
      expect(spy.mock.calls[2]?.[0]).toMatchObject({
        host: 'smtp.resend.com',
        port: 465,
        secure: true,
        ignoreTLS: false,
        requireTLS: false,
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('redacts internal auth headers from payment request logs', () => {
    expect(PAYMENT_LOG_REDACT_PATHS).toEqual(
      expect.arrayContaining([
        'req.headers["x-metrics-token"]',
        'req.headers["x-service-token"]',
        'req.headers["x-payment-signature"]',
      ]),
    );
  });
});

describe.skipIf(!pgUrl && !requirePg)(
  'POST /api/v1/notifications/emails integration (PostgreSQL, T032)',
  () => {
    const db = knex({ client: 'pg', connection: pgUrl });
    const sent: Array<{ to: string; templateKey: string }> = [];
    const mailer: NotificationMailer = {
      send: vi.fn(async (to, input) => {
        sent.push({ to, templateKey: input.templateKey });
        return `msg-${randomUUID()}`;
      }),
    };
    const service = createNotificationEmailService({
      database: db,
      encryptionKey: TEST_PAYLOAD_KEY,
      mailer,
    });
    const app = express();
    app.use(express.json());
    app.use(
      '/api/v1/notifications/emails',
      createNotificationEmailsRouter({
        serviceSecret: TEST_SECRET,
        service,
      }),
    );

    beforeAll(async () => {
      if (!pgUrl) {
        throw new Error('NOTIFICATION_TEST_DATABASE_URL required');
      }
      await db.migrate.latest({
        directory: 'services/notification/migrations',
      });
    });

    afterEach(async () => {
      await db('notification_attempts').del();
      await db('notification_jobs').del();
    });

    afterAll(async () => {
      await db('notification_attempts').del();
      await db('notification_jobs').del();
      await db.destroy();
    });

    it('authenticates X-Service-Secret, encrypts payload, deduplicates replays, and processes due job', async () => {
      const key = `booking_ticket:${randomUUID()}`;
      const body = {
        templateKey: 'booking_ticket',
        recipientEmail: 'an@skycinema.vn',
        referenceType: 'booking',
        referenceId: randomUUID(),
        payload: {
          bookingCode: 'SKC-20261220-TEST0001',
          movieTitle: 'Mai',
          cinemaName: 'SkyCinema',
          roomName: 'Phòng 01',
          startsAtIso: '2026-12-20T19:30:00+07:00',
          seats: ['B3'],
          combos: [],
          totalVnd: 85_000,
          qrContent: 'QR-TEST-001',
        },
      };

      const unauth = await request(app)
        .post('/api/v1/notifications/emails')
        .set('Idempotency-Key', key)
        .send(body);
      expect(unauth.status).toBe(401);

      const first = await request(app)
        .post('/api/v1/notifications/emails')
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send(body);
      expect(first.status).toBe(202);
      expect(first.body.data.idempotentReplay).toBe(false);

      const replay = await request(app)
        .post('/api/v1/notifications/emails')
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send(body);
      expect(replay.status).toBe(200);
      expect(replay.body.data.idempotentReplay).toBe(true);
      expect(replay.body.data.jobId).toBe(first.body.data.jobId);

      const conflict = await request(app)
        .post('/api/v1/notifications/emails')
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', key)
        .send({ ...body, recipientEmail: 'other@skycinema.vn' });
      expect(conflict.status).toBe(409);

      // Verify payload is encrypted at rest
      const row = await db('notification_jobs')
        .where({ id: first.body.data.jobId })
        .first();
      expect(row.template_data_encrypted).not.toContain(
        'SKC-20261220-TEST0001',
      );

      const processed = await service.processNextDueJob();
      expect(processed).toBe(true);
      expect(sent).toContainEqual({
        to: 'an@skycinema.vn',
        templateKey: 'booking_ticket',
      });
      const updated = await db('notification_jobs')
        .where({ id: first.body.data.jobId })
        .first();
      expect(updated.status).toBe('sent');
      expect(updated.template_data_encrypted).toBeNull();
      expect(updated.payload_key_version).toBeNull();
    });

    it('preserves encrypted payload on retry_wait and scrubs it on terminal failure', async () => {
      let current = new Date();
      const failingService = createNotificationEmailService({
        database: db,
        encryptionKey: TEST_PAYLOAD_KEY,
        mailer: {
          send: vi.fn(async () => {
            throw Object.assign(new Error('SMTP down'), {
              code: 'ECONNECTION',
            });
          }),
        },
        now: () => current,
      });

      const enqueued = await failingService.enqueue({
        callerService: 'core',
        idempotencyKey: `verify_email:${randomUUID()}`,
        request: {
          templateKey: 'verify_email',
          recipientEmail: 'retry@skycinema.vn',
          referenceType: 'user',
          referenceId: randomUUID(),
          payload: {
            fullName: 'Retry User',
            verificationUrl: 'https://skycinema.vn/verify-email?token=abc',
            expiresAtIso: '2026-12-21T10:00:00+07:00',
          },
        },
      });

      for (const attempt of [1, 2]) {
        current = new Date(current.getTime() + 10 * 60_000);
        expect(await failingService.processNextDueJob()).toBe(true);
        const row = await db('notification_jobs')
          .where({ id: enqueued.jobId })
          .first();
        expect(row.status).toBe('retry_wait');
        expect(row.attempt_count).toBe(attempt);
        expect(row.template_data_encrypted).not.toBeNull();
        expect(row.payload_key_version).toBe(1);
      }

      current = new Date(current.getTime() + 10 * 60_000);
      expect(await failingService.processNextDueJob()).toBe(true);
      const failed = await db('notification_jobs')
        .where({ id: enqueued.jobId })
        .first();
      expect(failed.status).toBe('failed');
      expect(failed.attempt_count).toBe(3);
      expect(failed.template_data_encrypted).toBeNull();
      expect(failed.payload_key_version).toBeNull();
    });

    it('ignores stalled synchronous auth-email and demo-email jobs', async () => {
      const stale = new Date(Date.now() - 60_000);
      const authJobId = randomUUID();
      const demoJobId = randomUUID();
      await db('notification_jobs').insert([
        {
          id: authJobId,
          caller_service: 'core',
          idempotency_key: `verify_email:${randomUUID()}`,
          request_hash: 'a'.repeat(64),
          template_key: 'verify_email',
          recipient_email: 'sync-auth@skycinema.vn',
          reference_type: 'user',
          reference_id: randomUUID(),
          template_data_encrypted: null,
          payload_key_version: null,
          payload_expires_at: new Date(stale.getTime() + 15 * 60_000),
          dispatch_mode: 'sync',
          status: 'sending',
          attempt_count: 1,
          max_attempts: 1,
          next_attempt_at: null,
          locked_until: stale,
          created_at: stale,
          updated_at: stale,
        },
        {
          id: demoJobId,
          caller_service: 'local-demo',
          idempotency_key: `demo:${randomUUID()}`,
          request_hash: 'b'.repeat(64),
          template_key: 'demo',
          recipient_email: 'sync-demo@skycinema.vn',
          reference_type: 'demo',
          reference_id: demoJobId,
          template_data_encrypted: null,
          payload_key_version: null,
          payload_expires_at: new Date(stale.getTime() + 15 * 60_000),
          dispatch_mode: 'sync',
          status: 'sending',
          attempt_count: 1,
          max_attempts: 1,
          next_attempt_at: null,
          locked_until: stale,
          created_at: stale,
          updated_at: stale,
        },
      ]);
      const syncMailer: NotificationMailer = {
        send: vi.fn(async () => `msg-${randomUUID()}`),
      };
      const isolatedService = createNotificationEmailService({
        database: db,
        encryptionKey: TEST_PAYLOAD_KEY,
        mailer: syncMailer,
      });

      expect(await isolatedService.processNextDueJob()).toBe(false);
      expect(syncMailer.send).not.toHaveBeenCalled();
      const rows = await db('notification_jobs')
        .whereIn('id', [authJobId, demoJobId])
        .orderBy('id');
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.status).toBe('sending');
        expect(row.attempt_count).toBe(1);
        expect(row.dispatch_mode).toBe('sync');
      }
    });

    it('exhausts a stale sending async job at max_attempts and scrubs its payload', async () => {
      const enqueued = await service.enqueue({
        callerService: 'core',
        idempotencyKey: `verify_email:${randomUUID()}`,
        request: {
          templateKey: 'verify_email',
          recipientEmail: 'exhausted@skycinema.vn',
          referenceType: 'user',
          referenceId: randomUUID(),
          payload: {
            fullName: 'Exhausted User',
            verificationUrl: 'https://skycinema.vn/verify-email?token=abc',
            expiresAtIso: '2026-12-21T10:00:00+07:00',
          },
        },
      });
      const stale = new Date(Date.now() - 60_000);
      await db('notification_jobs').where({ id: enqueued.jobId }).update({
        status: 'sending',
        attempt_count: 3,
        max_attempts: 3,
        locked_until: stale,
        next_attempt_at: stale,
        lease_token: randomUUID(),
        updated_at: stale,
      });
      const expiredAttemptId = randomUUID();
      await db('notification_attempts').insert({
        id: expiredAttemptId,
        job_id: enqueued.jobId,
        attempt_no: 3,
        status: 'sending',
        started_at: stale,
      });
      const exhaustionMailer: NotificationMailer = {
        send: vi.fn(async () => 'never-sent'),
      };
      const exhaustedService = createNotificationEmailService({
        database: db,
        encryptionKey: TEST_PAYLOAD_KEY,
        mailer: exhaustionMailer,
      });

      expect(await exhaustedService.processNextDueJob()).toBe(true);
      expect(exhaustionMailer.send).not.toHaveBeenCalled();
      const job = await db('notification_jobs')
        .where({ id: enqueued.jobId })
        .first();
      expect(job.status).toBe('failed');
      expect(job.last_error_code).toBe('RETRY_EXHAUSTED');
      expect(job.template_data_encrypted).toBeNull();
      expect(job.payload_key_version).toBeNull();
      expect(job.attempt_count).toBe(3);
      const attempt = await db('notification_attempts')
        .where({ id: expiredAttemptId })
        .first();
      expect(attempt.status).toBe('unknown');
      expect(attempt.error_code).toBe('LEASE_EXPIRED');
      expect(attempt.finished_at).not.toBeNull();
    });

    it('fences a stale worker so it cannot clobber a reclaimed sent job or its attempt', async () => {
      let current = new Date();
      let notifySendStarted: () => void = () => undefined;
      let releaseSend: (messageId: string) => void = () => undefined;
      const sendStarted = new Promise<void>((resolve) => {
        notifySendStarted = resolve;
      });
      const pendingSend = new Promise<string>((resolve) => {
        releaseSend = resolve;
      });
      const slowMailer: NotificationMailer = {
        send: vi.fn(async () => {
          notifySendStarted();
          return pendingSend;
        }),
      };
      const fastMailer: NotificationMailer = {
        send: vi.fn(async () => `worker2-${randomUUID()}`),
      };
      const worker1 = createNotificationEmailService({
        database: db,
        encryptionKey: TEST_PAYLOAD_KEY,
        mailer: slowMailer,
        now: () => current,
      });
      const worker2 = createNotificationEmailService({
        database: db,
        encryptionKey: TEST_PAYLOAD_KEY,
        mailer: fastMailer,
        now: () => current,
      });
      const enqueued = await worker1.enqueue({
        callerService: 'core',
        idempotencyKey: `verify_email:${randomUUID()}`,
        request: {
          templateKey: 'verify_email',
          recipientEmail: 'fence@skycinema.vn',
          referenceType: 'user',
          referenceId: randomUUID(),
          payload: {
            fullName: 'Fence User',
            verificationUrl: 'https://skycinema.vn/verify-email?token=abc',
            expiresAtIso: '2026-12-21T10:00:00+07:00',
          },
        },
      });

      const worker1Run = worker1.processNextDueJob();
      await sendStarted;
      const startedRow = await db('notification_jobs')
        .where({ id: enqueued.jobId })
        .first();
      const worker1LeaseToken = startedRow.lease_token;
      expect(worker1LeaseToken).toBeTypeOf('string');

      current = new Date(current.getTime() + 31_000);
      expect(await worker2.processNextDueJob()).toBe(true);
      const sentRow = await db('notification_jobs')
        .where({ id: enqueued.jobId })
        .first();
      expect(sentRow.status).toBe('sent');
      const worker2SentAt = new Date(sentRow.sent_at).getTime();

      current = new Date(current.getTime() + 5_000);
      releaseSend(`worker1-${randomUUID()}`);
      expect(await worker1Run).toBe(true);

      const finalJob = await db('notification_jobs')
        .where({ id: enqueued.jobId })
        .first();
      expect(finalJob.status).toBe('sent');
      expect(new Date(finalJob.sent_at).getTime()).toBe(worker2SentAt);
      const attempts = await db('notification_attempts')
        .where({ job_id: enqueued.jobId })
        .orderBy('attempt_no', 'asc');
      expect(attempts).toHaveLength(2);
      expect(attempts[0].status).toBe('unknown');
      expect(attempts[0].error_code).toBe('LEASE_EXPIRED');
      expect(attempts[0].lease_token).toBe(worker1LeaseToken);
      expect(attempts[1].status).toBe('accepted');
      expect(attempts[1].error_code).toBeNull();
      expect(slowMailer.send).toHaveBeenCalledTimes(1);
      expect(fastMailer.send).toHaveBeenCalledTimes(1);
    });
  },
);
