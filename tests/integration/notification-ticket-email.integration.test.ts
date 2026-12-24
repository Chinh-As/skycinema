import { randomUUID } from 'node:crypto';
import express from 'express';
import knex from 'knex';
import nodemailer from 'nodemailer';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNotificationEmailsRouter } from '../../services/notification/src/modules/emails/routes';
import {
  createNotificationEmailService,
  type NotificationMailer,
} from '../../services/notification/src/modules/emails/service';
import { renderNotificationEmail } from '../../services/notification/src/modules/emails/templates';

const pgUrl = process.env.NOTIFICATION_TEST_DATABASE_URL?.trim();
const requirePg = process.env.REQUIRE_PG_TESTS === '1';
const mailpitApi =
  process.env.MAILPIT_API_URL?.trim() || 'http://127.0.0.1:8025';
const smtpHost = process.env.SMTP_HOST?.trim() || '127.0.0.1';
const smtpPort = Number(process.env.SMTP_PORT || 1025);
const TEST_SECRET = 'test-notification-service-secret-32chars!';
const TEST_PAYLOAD_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('Multi-ticket booking_ticket email templates (T026)', () => {
  it('renders one inline QR PNG attachment per ticket and preserves legacy single-QR compatibility', async () => {
    const multi = await renderNotificationEmail({
      templateKey: 'booking_ticket',
      recipientEmail: 'multi@skycinema.vn',
      referenceType: 'booking',
      referenceId: 'b-multi',
      payload: {
        bookingCode: 'SKC-MULTI-001',
        movieTitle: 'Interstellar',
        cinemaName: 'SkyCinema Nguyễn Trãi',
        roomName: 'Phòng 01',
        startsAtIso: '2026-12-25T19:30:00+07:00',
        seats: ['A1', 'H1-H2'],
        combos: [],
        totalVnd: 225_000,
        qrContent: JSON.stringify({ v: 1, ticketCode: 'SKC-T1' }),
        tickets: [
          {
            ticketCode: 'SKC-T1',
            seatCode: 'A1',
            qrContent: JSON.stringify({ v: 1, ticketCode: 'SKC-T1' }),
          },
          {
            ticketCode: 'SKC-T2',
            seatCode: 'H1-H2',
            qrContent: JSON.stringify({ v: 1, ticketCode: 'SKC-T2' }),
          },
          {
            ticketCode: 'SKC-T3',
            seatCode: 'H1-H2',
            qrContent: JSON.stringify({ v: 1, ticketCode: 'SKC-T3' }),
          },
        ],
      },
    });
    expect(multi.attachments).toHaveLength(3);
    expect(multi.html).toContain('SKC-T1');
    expect(multi.html).toContain('SKC-T2');
    expect(multi.html).toContain('SKC-T3');
    for (const att of multi.attachments ?? []) {
      expect(att.contentType).toBe('image/png');
      expect(att.content.subarray(0, 4).toString('hex')).toBe('89504e47');
    }

    const legacy = await renderNotificationEmail({
      templateKey: 'booking_ticket',
      recipientEmail: 'legacy@skycinema.vn',
      referenceType: 'booking',
      referenceId: 'b-legacy',
      payload: {
        bookingCode: 'SKC-LEG-001',
        movieTitle: 'Mai',
        cinemaName: 'SkyCinema',
        roomName: 'Phòng 02',
        startsAtIso: '2026-12-25T20:00:00+07:00',
        seats: ['B5'],
        combos: [],
        totalVnd: 95_000,
        qrContent: JSON.stringify({ v: 1, ticketCode: 'SKC-LEGACY-1' }),
      },
    });
    expect(legacy.attachments).toHaveLength(1);
    expect(legacy.attachments?.[0]?.contentType).toBe('image/png');
  });
});

describe.skipIf(!pgUrl && !requirePg)(
  'Multi-ticket email delivery to Mailpit (PostgreSQL, T026)',
  () => {
    const db = knex({ client: 'pg', connection: pgUrl });
    const transport = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: false,
    });
    const mailer: NotificationMailer = {
      send: async (to, input) => {
        const rendered = await renderNotificationEmail({
          ...input,
          recipientEmail: to,
        });
        const info = await transport.sendMail({
          from: 'no-reply@skycinema.local',
          to,
          subject: rendered.subject,
          text: rendered.text,
          html: rendered.html,
          attachments: rendered.attachments,
        });
        return info.messageId;
      },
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
      if (!pgUrl) throw new Error('NOTIFICATION_TEST_DATABASE_URL required');
      await db.migrate.latest({
        directory: 'services/notification/migrations',
      });
    });

    afterAll(async () => {
      await db('notification_attempts').del();
      await db('notification_jobs').del();
      transport.close();
      await db.destroy();
    });

    it('delivers all 3 QR attachments to Mailpit and deduplicates job retries', async () => {
      const bookingCode = `SKC-MP-${randomUUID().slice(0, 8).toUpperCase()}`;
      const idempotencyKey = `booking_ticket:v2:${randomUUID()}`;
      const recipient = `t026-${randomUUID().slice(0, 6)}@skycinema.local`;
      const body = {
        templateKey: 'booking_ticket',
        recipientEmail: recipient,
        referenceType: 'booking',
        referenceId: randomUUID(),
        payload: {
          bookingCode,
          movieTitle: 'Đào, Phở và Piano',
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 01',
          startsAtIso: '2026-12-25T19:30:00+07:00',
          seats: ['A1', 'H1-H2'],
          combos: [],
          totalVnd: 225_000,
          qrContent: JSON.stringify({ v: 1, ticketCode: 'SKC-M1' }),
          tickets: [
            {
              ticketCode: 'SKC-M1',
              seatCode: 'A1',
              qrContent: JSON.stringify({ v: 1, ticketCode: 'SKC-M1' }),
            },
            {
              ticketCode: 'SKC-M2',
              seatCode: 'H1-H2',
              qrContent: JSON.stringify({ v: 1, ticketCode: 'SKC-M2' }),
            },
            {
              ticketCode: 'SKC-M3',
              seatCode: 'H1-H2',
              qrContent: JSON.stringify({ v: 1, ticketCode: 'SKC-M3' }),
            },
          ],
        },
      };

      const first = await request(app)
        .post('/api/v1/notifications/emails')
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', idempotencyKey)
        .send(body);
      expect(first.status).toBe(202);

      // Replaying the same idempotency key does NOT enqueue a second job
      const replay = await request(app)
        .post('/api/v1/notifications/emails')
        .set('X-Service-Secret', TEST_SECRET)
        .set('Idempotency-Key', idempotencyKey)
        .send(body);
      expect(replay.status).toBe(200);
      expect(replay.body.data.idempotentReplay).toBe(true);
      expect(replay.body.data.jobId).toBe(first.body.data.jobId);

      // Process due jobs once
      const processed = await service.processNextDueJob();
      expect(processed).toBe(true);

      const listRes = await fetch(`${mailpitApi}/api/v1/messages?limit=25`);
      expect(listRes.ok).toBe(true);
      const listJson = (await listRes.json()) as {
        messages: Array<{ ID: string; Subject: string }>;
      };
      const matched = listJson.messages.filter((m) =>
        m.Subject.includes(bookingCode),
      );
      expect(matched).toHaveLength(1);

      const detailRes = await fetch(
        `${mailpitApi}/api/v1/message/${matched[0]!.ID}`,
      );
      expect(detailRes.ok).toBe(true);
      const detail = (await detailRes.json()) as {
        Inline?: Array<{ FileName: string }>;
        Attachments?: Array<{ FileName: string }>;
      };
      const totalQrParts =
        (detail.Inline?.length ?? 0) + (detail.Attachments?.length ?? 0);
      expect(totalQrParts).toBe(3);
    });
  },
);
