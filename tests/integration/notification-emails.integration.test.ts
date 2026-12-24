import { randomUUID } from 'node:crypto';
import knex from 'knex';
import nodemailer from 'nodemailer';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createNotificationEmailsRouter } from '../../services/notification/src/modules/emails/routes';
import {
  createNotificationEmailService,
  createNotificationMailer,
  type NotificationMailer,
} from '../../services/notification/src/modules/emails/service';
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
  },
);
