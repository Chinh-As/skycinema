import {
  adminBookingRefundRequestSchema,
  buildRefundIdempotencyKey,
  paymentRefundHeadersSchema,
  paymentRefundRequestSchema,
  paymentRefundResponseSchema,
} from '@skycinema/contracts';
import { describe, expect, it } from 'vitest';

const bookingId = '00000000-0000-4000-8000-0000000000b1';
const paymentId = '00000000-0000-4000-8000-0000000000a1';

describe('payment refund contracts', () => {
  it('validates the refund request (amount optional, reasons restricted)', () => {
    expect(
      paymentRefundRequestSchema.parse({ reason: 'booking_expired' }),
    ).toEqual({ reason: 'booking_expired' });
    expect(
      paymentRefundRequestSchema.parse({
        reason: 'amount_mismatch',
        amountVnd: 50000,
      }).amountVnd,
    ).toBe(50000);
    for (const bad of [
      { reason: 'because' },
      { reason: 'booking_cancelled', amountVnd: 0 },
      { reason: 'booking_cancelled', amountVnd: 10.5 },
      { reason: 'booking_cancelled', extra: true },
      { reason: 'booking_cancelled', amountVnd: 50000, bookingId: 'forged' },
    ]) {
      expect(() => paymentRefundRequestSchema.parse(bad)).toThrow();
    }
  });

  it('builds a deterministic idempotency key accepted by the header schema', () => {
    const key = buildRefundIdempotencyKey(bookingId, paymentId);
    expect(key).toBe(`refund:${bookingId}:${paymentId}`);
    expect(
      paymentRefundHeadersSchema.parse({ 'idempotency-key': key }),
    ).toEqual({
      'idempotency-key': key,
    });
    expect(() =>
      paymentRefundHeadersSchema.parse({ 'idempotency-key': 'bad key!' }),
    ).toThrow();
  });

  it('validates the refund response incl. pending refunds without completion time', () => {
    const data = {
      refundId: '00000000-0000-4000-8000-0000000000f1',
      paymentId,
      amountVnd: 180000,
      reason: 'booking_cancelled',
      status: 'succeeded',
      completedAtIso: '2026-12-20T10:00:00+07:00',
    };
    expect(paymentRefundResponseSchema.parse({ data }).data.status).toBe(
      'succeeded',
    );
    expect(
      paymentRefundResponseSchema.parse({
        data: { ...data, status: 'pending', completedAtIso: null },
      }).data.completedAtIso,
    ).toBeNull();
    expect(() =>
      paymentRefundResponseSchema.parse({ data: { ...data, amountVnd: 0 } }),
    ).toThrow();
  });

  it('validates the admin booking refund request', () => {
    expect(
      adminBookingRefundRequestSchema.parse({
        reason: 'showtime_cancelled',
        note: '  Hủy suất chiếu  ',
      }).note,
    ).toBe('Hủy suất chiếu');
    expect(() =>
      adminBookingRefundRequestSchema.parse({
        reason: 'booking_cancelled',
        note: 'x'.repeat(501),
      }),
    ).toThrow();
  });
});
