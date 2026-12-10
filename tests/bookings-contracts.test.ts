import { describe, it, expect } from 'vitest';
import {
  createSeatHoldRequestSchema,
  paymentCallbackAckSchema,
  paymentCallbackPayloadSchema,
  paymentTransactionRequestSchema,
  paymentTransactionResponseSchema,
  showtimeSeatsResponseSchema,
} from '@skycinema/contracts';
import {
  signPaymentCallback,
  verifyPaymentCallbackSignature,
} from '@skycinema/contracts/payment-signature';

describe('Bookings & Payment Contracts (Spec 003)', () => {
  const secret = 'test_shared_payment_callback_secret_32bytes';

  it('validates PaymentTransactionRequest and PaymentTransactionResponse', () => {
    const req = paymentTransactionRequestSchema.parse({
      bookingRef: 'SKC-20261207-8F2K9Q',
      amountVnd: 305_000,
      currency: 'VND',
      expiresAtIso: '2026-12-07T15:05:00.000Z',
      description: 'SkyCinema SKC-20261207-8F2K9Q - 2 ghe',
      idempotencyKey: 'tx-init:SKC-20261207-8F2K9Q',
    });
    expect(req.currency).toBe('VND');

    expect(() =>
      paymentTransactionRequestSchema.parse({
        ...req,
        amountVnd: 0,
      }),
    ).toThrow();

    const res = paymentTransactionResponseSchema.parse({
      data: {
        paymentTransactionId: 'pay_tx_01J9XYZ',
        bookingRef: req.bookingRef,
        amountVnd: 305_000,
        currency: 'VND',
        status: 'pending',
        checkoutUrl: 'http://localhost:8080/payments?tx=pay_tx_01J9XYZ',
        expiresAtIso: '2026-12-07T15:05:00.000Z',
      },
    });
    expect(res.data.status).toBe('pending');
  });

  it('signs and verifies HMAC-SHA256 payment callbacks within ±300s window', () => {
    const payload = paymentCallbackPayloadSchema.parse({
      paymentTransactionId: 'pay_tx_01J9XYZ',
      bookingRef: 'SKC-20261207-8F2K9Q',
      paymentEventId: 'evt_pay_01J9XZ1',
      status: 'succeeded',
      amountVnd: 305_000,
      confirmedAtIso: '2026-12-07T15:02:18.000Z',
    });
    const rawBody = JSON.stringify(payload);
    const nowSec = 1_796_630_000;
    const { timestampHeader, signatureHeader } = signPaymentCallback(
      rawBody,
      nowSec,
      secret,
    );

    expect(
      verifyPaymentCallbackSignature({
        rawBody,
        timestampHeader,
        signatureHeader,
        secret,
        nowEpochSec: nowSec + 120,
      }),
    ).toEqual({ ok: true, timestampSec: nowSec });

    // Tampered body
    expect(
      verifyPaymentCallbackSignature({
        rawBody: rawBody.replace('305000', '1000'),
        timestampHeader,
        signatureHeader,
        secret,
        nowEpochSec: nowSec,
      }),
    ).toEqual({ ok: false, reason: 'SIGNATURE_MISMATCH' });

    // Expired timestamp window (> 300s)
    expect(
      verifyPaymentCallbackSignature({
        rawBody,
        timestampHeader,
        signatureHeader,
        secret,
        nowEpochSec: nowSec + 301,
      }),
    ).toEqual({ ok: false, reason: 'TIMESTAMP_OUT_OF_WINDOW' });

    // Missing headers
    expect(
      verifyPaymentCallbackSignature({
        rawBody,
        timestampHeader: undefined,
        signatureHeader,
        secret,
        nowEpochSec: nowSec,
      }),
    ).toEqual({ ok: false, reason: 'MISSING_HEADERS' });
  });

  it('validates the 4 agreed payment callback handling outcomes (on-time, duplicate idempotent, late after expired, late after cancelled)', () => {
    const onTime = paymentCallbackAckSchema.parse({
      data: {
        accepted: true,
        alreadyProcessed: false,
        bookingRef: 'SKC-20261207-8F2K9Q',
        bookingStatus: 'confirmed',
        outcome: 'confirmed',
        refundRequired: false,
      },
    });
    expect(onTime.data.refundRequired).toBe(false);

    const duplicate = paymentCallbackAckSchema.parse({
      data: {
        accepted: true,
        alreadyProcessed: true,
        bookingRef: 'SKC-20261207-8F2K9Q',
        bookingStatus: 'confirmed',
        outcome: 'confirmed',
        refundRequired: false,
      },
    });
    expect(duplicate.data.alreadyProcessed).toBe(true);

    const lateAfterExpired = paymentCallbackAckSchema.parse({
      data: {
        accepted: true,
        alreadyProcessed: false,
        bookingRef: 'SKC-20261207-EXPIRED',
        bookingStatus: 'expired',
        outcome: 'late_payment_refund_required',
        refundRequired: true,
      },
    });
    expect(lateAfterExpired.data.bookingStatus).toBe('expired');
    expect(lateAfterExpired.data.refundRequired).toBe(true);

    const lateAfterCancelled = paymentCallbackAckSchema.parse({
      data: {
        accepted: true,
        alreadyProcessed: false,
        bookingRef: 'SKC-20261207-CANCEL',
        bookingStatus: 'cancelled',
        outcome: 'late_payment_refund_required',
        refundRequired: true,
      },
    });
    expect(lateAfterCancelled.data.bookingStatus).toBe('cancelled');
    expect(lateAfterCancelled.data.refundRequired).toBe(true);
  });

  it('strips unknown client-forged fields from createSeatHoldRequestSchema and validates showtimeSeatsResponseSchema', () => {
    const parsedHoldReq = createSeatHoldRequestSchema.parse({
      seatIds: ['seat-E5'],
      expiresAtIso: '2099-01-01T00:00:00.000Z',
      priceVnd: 1,
    });
    expect(parsedHoldReq).toEqual({ seatIds: ['seat-E5'] });

    const parsedMap = showtimeSeatsResponseSchema.parse({
      data: {
        showtimeId: 'demo-showtime-01',
        movieId: 'm1',
        movieTitle: 'Đào, Phở và Piano',
        ageRating: 'T13',
        formatLabel: '2D Phụ đề',
        durationMinutes: 100,
        cinemaId: 'c1',
        cinemaName: 'SkyCinema Nguyễn Trãi',
        roomName: 'Phòng 03',
        startsAtIso: '2026-12-20T19:30:00+07:00',
        onlineBookingClosed: false,
        serverNowIso: '2026-12-07T15:00:00.000Z',
        layoutSource: 'seeded_fallback',
        rows: ['A'],
        seats: [
          {
            id: 'seat-A1',
            code: 'A1',
            row: 'A',
            col: 1,
            type: 'standard',
            status: 'available',
            priceVnd: 75_000,
            seatCount: 1,
          },
        ],
        activeHold: null,
      },
    });
    expect(parsedMap.data.activeHold).toBeNull();
  });
});
