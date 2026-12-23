import { randomUUID } from 'node:crypto';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createNotificationEmailsRouter } from '../../services/notification/src/modules/emails/routes';
import {
  createNotificationEmailService,
  type NotificationMailer,
} from '../../services/notification/src/modules/emails/service';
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
    });
  },
);
