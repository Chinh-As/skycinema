import {
  enqueueNotificationEmailResponseSchema,
  enqueueNotificationEmailSchema,
  notificationEmailHeadersSchema,
} from '@skycinema/contracts';
import { describe, expect, it } from 'vitest';

const expiresAtIso = '2026-12-21T10:00:00+07:00';

const verifyEmail = {
  templateKey: 'verify_email',
  recipientEmail: 'an@example.com',
  referenceType: 'user',
  referenceId: '00000000-0000-4000-8000-000000000001',
  payload: {
    fullName: 'Nguyễn Văn An',
    verificationUrl: 'http://localhost:5173/verify-email?token=abc',
    expiresAtIso,
  },
};

const bookingTicket = {
  templateKey: 'booking_ticket',
  recipientEmail: 'an@example.com',
  referenceType: 'booking',
  referenceId: 'SKY-ABC123',
  payload: {
    bookingCode: 'SKY-ABC123',
    movieTitle: 'Phim A',
    cinemaName: 'SkyCinema Quận 1',
    roomName: 'Phòng 1',
    startsAtIso: '2026-12-22T19:30:00+07:00',
    seats: ['A1', 'A2'],
    totalVnd: 180000,
    qrContent: 'SKY-ABC123',
  },
};

describe('notification contracts', () => {
  it('accepts every template with a valid payload', () => {
    expect(enqueueNotificationEmailSchema.parse(verifyEmail).templateKey).toBe(
      'verify_email',
    );
    expect(
      enqueueNotificationEmailSchema.parse({
        ...verifyEmail,
        templateKey: 'reset_password',
        payload: {
          fullName: 'An',
          resetUrl: 'http://localhost:5173/reset-password?token=abc',
          expiresAtIso,
        },
      }).templateKey,
    ).toBe('reset_password');

    const ticket = enqueueNotificationEmailSchema.parse(bookingTicket);
    expect(
      ticket.templateKey === 'booking_ticket' && ticket.payload.combos,
    ).toEqual([]);

    for (const templateKey of [
      'booking_cancelled',
      'payment_refund_required',
    ] as const) {
      expect(
        enqueueNotificationEmailSchema.parse({
          ...bookingTicket,
          templateKey,
          payload: {
            bookingCode: 'SKY-ABC123',
            refundAmountVnd: 180000,
            refundStatus: 'required',
          },
        }).templateKey,
      ).toBe(templateKey);
    }
  });

  it('rejects payloads that do not match the template', () => {
    expect(() =>
      enqueueNotificationEmailSchema.parse({
        ...verifyEmail,
        payload: bookingTicket.payload,
      }),
    ).toThrow();
    expect(() =>
      enqueueNotificationEmailSchema.parse({
        ...verifyEmail,
        payload: { ...verifyEmail.payload, verificationUrl: 'not a url' },
      }),
    ).toThrow();
    expect(() =>
      enqueueNotificationEmailSchema.parse({
        ...bookingTicket,
        payload: { ...bookingTicket.payload, totalVnd: 180000.5 },
      }),
    ).toThrow();
    expect(() =>
      enqueueNotificationEmailSchema.parse({
        ...bookingTicket,
        payload: { ...bookingTicket.payload, seats: [] },
      }),
    ).toThrow();
    expect(() =>
      enqueueNotificationEmailSchema.parse({
        ...bookingTicket,
        payload: { ...bookingTicket.payload, unexpected: true },
      }),
    ).toThrow();
  });

  it('rejects non-http(s) verification and reset URLs', () => {
    const badUrls = [
      'javascript:alert(1)',
      'data:text/html,<script>',
      'file:///etc/passwd',
    ];
    for (const url of badUrls) {
      expect(() =>
        enqueueNotificationEmailSchema.parse({
          ...verifyEmail,
          payload: { ...verifyEmail.payload, verificationUrl: url },
        }),
      ).toThrow();
      expect(() =>
        enqueueNotificationEmailSchema.parse({
          ...verifyEmail,
          templateKey: 'reset_password',
          payload: {
            fullName: 'An',
            resetUrl: url,
            expiresAtIso,
          },
        }),
      ).toThrow();
    }

    for (const url of [
      'http://localhost:5173/verify-email?token=abc',
      'https://skycinema.vn/reset-password?token=abc',
    ]) {
      expect(
        enqueueNotificationEmailSchema.parse({
          ...verifyEmail,
          payload: { ...verifyEmail.payload, verificationUrl: url },
        }).templateKey,
      ).toBe('verify_email');
      expect(
        enqueueNotificationEmailSchema.parse({
          ...verifyEmail,
          templateKey: 'reset_password',
          payload: {
            fullName: 'An',
            resetUrl: url,
            expiresAtIso,
          },
        }).templateKey,
      ).toBe('reset_password');
    }
  });

  it('rejects unknown templates, bad recipients and mismatched reference types', () => {
    expect(() =>
      enqueueNotificationEmailSchema.parse({
        ...verifyEmail,
        templateKey: 'newsletter',
      }),
    ).toThrow();
    expect(() =>
      enqueueNotificationEmailSchema.parse({
        ...verifyEmail,
        recipientEmail: 'nope',
      }),
    ).toThrow();
    expect(() =>
      enqueueNotificationEmailSchema.parse({
        ...verifyEmail,
        referenceType: 'booking',
      }),
    ).toThrow();
    expect(() =>
      enqueueNotificationEmailSchema.parse({
        ...bookingTicket,
        unexpected: true,
      }),
    ).toThrow();
  });

  it('validates the idempotency header and response', () => {
    expect(
      notificationEmailHeadersSchema.parse({
        'idempotency-key': 'verify_email:user-1',
      }),
    ).toBeTruthy();
    expect(() =>
      notificationEmailHeadersSchema.parse({ 'idempotency-key': 'short' }),
    ).toThrow();
    expect(
      enqueueNotificationEmailResponseSchema.parse({
        data: {
          jobId: '00000000-0000-4000-8000-0000000000aa',
          status: 'pending',
          idempotentReplay: false,
        },
      }).data.idempotentReplay,
    ).toBe(false);
  });
});
