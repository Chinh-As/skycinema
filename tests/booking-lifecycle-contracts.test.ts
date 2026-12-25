import { describe, expect, it } from 'vitest';
import { renderNotificationEmail } from '../services/notification/src/modules/emails/templates';
import {
  REFUND_REASONS,
  audienceTicketSchema,
  bookingTicketPayloadSchema,
  confirmCheckInRequestSchema,
  paymentCallbackEventResponseSchema,
  refundCallbackPayloadSchema,
  ticketAdmissionSchema,
  ticketValidationReasonSchema,
  ticketValidationResponseSchema,
} from '@skycinema/contracts';

const ticket = {
  ticketCode: 'TICKET-A1',
  bookingCode: 'SKY-BOOKING',
  customerName: 'Nguyễn An',
  seatCodes: ['A1'],
  ticketStatus: 'valid',
};
const callback = {
  paymentTransactionId: '00000000-0000-4000-8000-000000000001',
  refundId: '00000000-0000-4000-8000-000000000002',
  paymentEventId: '00000000-0000-4000-8000-000000000003',
  bookingRef: 'SKY-BOOKING',
  eventType: 'payment.refunded',
  status: 'succeeded',
  amountVnd: 150000,
  reason: 'booking_cancelled',
  confirmedAtIso: '2026-12-22T00:00:00Z',
};

describe('booking lifecycle contracts', () => {
  it('requires a seat code for each admission', () => {
    const admission = {
      ticketCode: 'TICKET-A1',
      qrPayload: 'QR-A1',
      status: 'valid',
      issuedAtIso: '2026-12-22T00:00:00Z',
    };
    expect(ticketAdmissionSchema.safeParse(admission).success).toBe(false);
    expect(
      ticketAdmissionSchema.parse({ ...admission, seatCode: 'A1' }).seatCode,
    ).toBe('A1');
  });

  it('rejects audience PII and accepts only the public projection', () => {
    const row = {
      ...ticket,
      checkInStatus: 'not_checked_in',
      checkedInAtIso: null,
    };
    expect(audienceTicketSchema.parse(row)).toEqual(row);
    for (const field of ['email', 'phone', 'customerEmail', 'customerPhone']) {
      expect(
        audienceTicketSchema.safeParse({ ...row, [field]: 'private' }).success,
      ).toBe(false);
    }
  });

  it('separates validation responses from explicit confirmation input', () => {
    expect(
      ticketValidationResponseSchema.parse({
        data: { valid: true, reasonCode: null, ticket },
      }).data.ticket,
    ).toEqual(ticket);
    expect(
      confirmCheckInRequestSchema.parse({ ticketCode: ' TICKET-A1 ' }),
    ).toEqual({ ticketCode: 'TICKET-A1' });
    expect(
      confirmCheckInRequestSchema.safeParse({
        ticketCode: 'TICKET-A1',
        cinemaId: 'forged',
      }).success,
    ).toBe(false);
    expect(
      confirmCheckInRequestSchema.safeParse({ ticketCode: ' ' }).success,
    ).toBe(false);
  });

  it('rejects contradictory validation outcomes', () => {
    for (const data of [
      { valid: true, reasonCode: 'ALREADY_USED', ticket },
      { valid: true, reasonCode: null, ticket: null },
      { valid: false, reasonCode: null, ticket: null },
    ])
      expect(ticketValidationResponseSchema.safeParse({ data }).success).toBe(
        false,
      );
  });

  it('keeps rejection outcomes distinct for ticket, payment, showtime and cinema failures', () => {
    const reasons = [
      'TICKET_NOT_FOUND',
      'TICKET_INVALID',
      'PAYMENT_NOT_CONFIRMED',
      'TICKET_VOIDED',
      'ALREADY_USED',
      'WRONG_SHOWTIME',
      'WRONG_CINEMA',
    ] as const;
    expect(
      reasons.map((reason) => ticketValidationReasonSchema.parse(reason)),
    ).toEqual(reasons);
    expect(ticketValidationReasonSchema.safeParse('UNKNOWN').success).toBe(
      false,
    );
  });

  it('renders each admission QR even without a legacy QR field', async () => {
    const tickets = [1, 2, 3].map((n) => ({
      ticketCode: `TICKET-${n}`,
      seatCode: `A${n}`,
      qrContent: `QR-${n}`,
    }));
    const payload = bookingTicketPayloadSchema.parse({
      bookingCode: 'SKY-MULTI',
      movieTitle: '<Phim>',
      cinemaName: 'Rạp',
      roomName: '1',
      startsAtIso: '2026-12-22T00:00:00Z',
      seats: ['A1', 'A2', 'A3'],
      totalVnd: 225000,
      tickets,
    });
    const rendered = await renderNotificationEmail({
      templateKey: 'booking_ticket',
      recipientEmail: 'an@example.com',
      referenceType: 'booking',
      referenceId: 'booking-1',
      payload,
    });
    expect(rendered.attachments).toHaveLength(3);
    expect(
      new Set(rendered.attachments!.map((attachment) => attachment.cid)).size,
    ).toBe(3);
    expect(
      new Set(
        rendered.attachments!.map((attachment) =>
          attachment.content.toString('hex'),
        ),
      ).size,
    ).toBe(3);
    for (const ticket of tickets) {
      expect(rendered.html).toContain(ticket.ticketCode);
      expect(rendered.text).toContain(ticket.ticketCode);
    }
    expect(rendered.html).not.toContain('<Phim>');
    expect(
      bookingTicketPayloadSchema.safeParse({ ...payload, tickets: undefined })
        .success,
    ).toBe(false);
  });

  it.each(['succeeded', 'failed'])(
    'accepts refund callback outcome %s',
    (status) => {
      expect(
        refundCallbackPayloadSchema.parse({ ...callback, status }).status,
      ).toBe(status);
    },
  );

  it.each(REFUND_REASONS)('accepts refund callback reason %s', (reason) => {
    expect(
      refundCallbackPayloadSchema.parse({ ...callback, reason }).reason,
    ).toBe(reason);
  });

  it('accepts both payment and refund ACK payloads in payment callback event responses', () => {
    const baseEvent = {
      id: '00000000-0000-4000-8000-000000000010',
      paymentTransactionId: '00000000-0000-4000-8000-000000000001',
      deliveryStatus: 'delivered' as const,
      attemptCount: 1,
      maxAttempts: 5,
      refundRequired: false,
      lastErrorCode: null,
      nextAttemptAtIso: null,
      deliveredAtIso: '2026-12-22T00:00:00Z',
      attempts: [
        { attemptNo: 1, status: 'delivered', httpStatus: 200, errorCode: null },
      ],
    };
    const paymentAck = {
      data: {
        accepted: true,
        alreadyProcessed: false,
        bookingRef: 'SKY-BOOKING',
        bookingStatus: 'confirmed' as const,
        outcome: 'confirmed' as const,
        refundRequired: false,
      },
    };
    const refundAck = {
      data: {
        accepted: true as const,
        alreadyProcessed: false,
        bookingRef: 'SKY-BOOKING',
        refundId: '00000000-0000-4000-8000-000000000002',
        refundStatus: 'refunded' as const,
      },
    };
    expect(
      paymentCallbackEventResponseSchema.parse({
        data: { ...baseEvent, ack: paymentAck },
      }).data.ack,
    ).toEqual(paymentAck);
    expect(
      paymentCallbackEventResponseSchema.parse({
        data: { ...baseEvent, ack: refundAck },
      }).data.ack,
    ).toEqual(refundAck);
  });

  it('rejects incomplete, forged or nonterminal refund callbacks', () => {
    for (const change of [
      { refundId: undefined },
      { paymentEventId: 'bad' },
      { amountVnd: 0 },
      { amountVnd: 1.5 },
      { status: 'pending' },
      { eventType: 'payment.completed' },
      { reason: 'unknown_reason' },
      { extra: true },
    ]) {
      expect(
        refundCallbackPayloadSchema.safeParse({ ...callback, ...change })
          .success,
      ).toBe(false);
    }
  });

  it('accepts multiple ticket QR payloads alongside the legacy email field', () => {
    const payload = {
      bookingCode: 'SKY-BOOKING',
      movieTitle: 'Phim',
      cinemaName: 'Rạp',
      roomName: '1',
      startsAtIso: '2026-12-22T00:00:00Z',
      seats: ['A1'],
      totalVnd: 150000,
      qrContent: 'QR-A1',
    };
    const tickets = [1, 2].map((n) => ({
      ticketCode: `TICKET-${n}`,
      seatCode: 'A1',
      qrContent: `QR-${n}`,
    }));
    expect(bookingTicketPayloadSchema.parse(payload).qrContent).toBe('QR-A1');
    expect(
      bookingTicketPayloadSchema.parse({ ...payload, tickets }).tickets,
    ).toEqual(tickets);
    expect(
      bookingTicketPayloadSchema.safeParse({ ...payload, tickets: [] }).success,
    ).toBe(false);
    expect(
      bookingTicketPayloadSchema.safeParse({
        ...payload,
        tickets: Array(9).fill(tickets[0]),
      }).success,
    ).toBe(false);
  });
});
