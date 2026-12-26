import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnqueueNotificationEmail } from '@skycinema/contracts';
const mail = vi.hoisted(() => ({
  sendMail: vi.fn(),
  createTransport: vi.fn(),
}));
vi.mock('nodemailer', () => ({
  default: { createTransport: mail.createTransport },
}));
import { createSmtpTransport } from '../services/notification/src/smtp';
import { createNotificationMailer } from '../services/notification/src/modules/emails/service';
import { createAuthEmailMailer } from '../services/notification/src/modules/auth-email/mailer';
import { parseEnv } from '../services/notification/src/config';

beforeEach(() => {
  vi.clearAllMocks();
  mail.createTransport.mockReturnValue({ sendMail: mail.sendMail });
  mail.sendMail.mockResolvedValue({
    accepted: ['buyer@gmail.com'],
    messageId: 'message-1',
  });
});
const options = {
  host: 'smtp-relay.brevo.com',
  port: 2525,
  from: 'sender@example.com',
  username: 'smtp-login',
  password: 'smtp-test-key',
};

describe('authenticated SMTP delivery', () => {
  it('keeps Mailpit without authentication and without TLS', () => {
    createSmtpTransport({
      host: 'mailpit',
      port: 1025,
      from: 'local@example.test',
    });
    expect(mail.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        secure: false,
        ignoreTLS: true,
        requireTLS: false,
        disableFileAccess: true,
        disableUrlAccess: true,
      }),
    );
    expect(mail.createTransport.mock.calls[0]![0]).not.toHaveProperty('auth');
  });
  it('requires STARTTLS with authenticated external SMTP on 2525', () => {
    createSmtpTransport(options);
    expect(mail.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: options.host,
        port: 2525,
        secure: false,
        ignoreTLS: false,
        requireTLS: true,
        auth: { user: options.username, pass: options.password },
      }),
    );
  });
  it('supports implicit TLS on 465 without disabling certificate verification', () => {
    createSmtpTransport({ ...options, port: 465 });
    const config = mail.createTransport.mock.calls[0]![0];
    expect(config).toMatchObject({ secure: true, ignoreTLS: false });
    expect(config).not.toHaveProperty('tls.rejectUnauthorized', false);
  });
  it('rejects half-configured credentials in schema and transport', () => {
    expect(() => createSmtpTransport({ ...options, password: '' })).toThrow(
      'configured together',
    );
    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
        SMTP_USER: 'login',
      }),
    ).toThrow('SMTP_USER');
    expect(() => createSmtpTransport({ ...options, username: '' })).toThrow(
      'configured together',
    );
  });
  it('delivers account emails to the recipient using configured sender', async () => {
    await createAuthEmailMailer(options)({
      template: 'verify_email',
      email: 'buyer@gmail.com',
      fullName: 'Buyer',
      actionUrl: 'https://example.test/verify',
      expiresAt: '2026-12-28T10:00:00Z',
      messageId: 'auth-message-1',
    });
    expect(mail.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: options.from,
        to: 'buyer@gmail.com',
        messageId: 'auth-message-1',
      }),
    );
  });
  it('preserves inline QR attachments when sending a booking ticket to Gmail', async () => {
    const input: EnqueueNotificationEmail = {
      templateKey: 'booking_ticket',
      recipientEmail: 'buyer@gmail.com',
      referenceType: 'booking',
      referenceId: 'booking-1',
      payload: {
        bookingCode: 'SKC-TEST-1',
        movieTitle: 'Test movie',
        cinemaName: 'Test cinema',
        roomName: 'Room 1',
        startsAtIso: '2026-12-28T19:00:00+07:00',
        seats: ['A1'],
        combos: [],
        totalVnd: 75000,
        qrContent: 'test-only-ticket',
      },
    };
    expect(
      await createNotificationMailer(options).send(
        'buyer@gmail.com',
        input,
        'ticket-message-1',
      ),
    ).toBe('message-1');
    const envelope = mail.sendMail.mock.calls[0]![0];
    expect(envelope.to).toBe('buyer@gmail.com');
    expect(envelope.attachments).toHaveLength(1);
    expect(envelope.attachments[0].contentType).toBe('image/png');
    expect(envelope.attachments[0].content.subarray(0, 4).toString('hex')).toBe(
      '89504e47',
    );
    expect(envelope.html).toContain('cid:' + envelope.attachments[0].cid);
  });
  it('does not report successful delivery when SMTP rejects the recipient', async () => {
    mail.sendMail.mockResolvedValue({ accepted: [], messageId: 'rejected' });
    await expect(
      createAuthEmailMailer(options)({
        template: 'verify_email',
        email: 'buyer@gmail.com',
        fullName: 'Buyer',
        actionUrl: 'https://example.test/verify',
        expiresAt: '2026-12-28T10:00:00Z',
        messageId: 'auth-1',
      }),
    ).rejects.toMatchObject({ code: 'EENVELOPE' });
  });
});
