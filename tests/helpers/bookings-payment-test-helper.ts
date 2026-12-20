import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { expect } from 'vitest';
import {
  bookingDetailResponseSchema,
  createSeatHoldResponseSchema,
  type PaymentTransactionRequest,
  type PaymentTransactionResponse,
} from '@skycinema/contracts';
import type { createApp } from '../../services/core/src/app';
import { BookingsError } from '../../services/core/src/modules/bookings/bookings.errors';
import type { PaymentServiceClient } from '../../services/core/src/modules/bookings/payment-client';

export const CALLBACK_SECRET = 'test-payment-callback-secret-32-chars!!';

export function extractCookie(res: request.Response, name: string): string {
  const setCookie = res.headers['set-cookie'];
  if (!Array.isArray(setCookie)) {
    throw new Error(`Missing Set-Cookie for ${name}`);
  }
  const found = setCookie.find((entry) => entry.startsWith(`${name}=`));
  if (!found) {
    throw new Error(`Cookie ${name} not found in Set-Cookie`);
  }
  return found.split(';')[0];
}

export class FakePaymentServiceClient implements PaymentServiceClient {
  readonly transactions = new Map<string, PaymentTransactionResponse['data']>();
  readonly createdRequests: PaymentTransactionRequest[] = [];
  failMode: 'none' | 'not_configured' | 'upstream_error' = 'none';

  async createTransaction(input: PaymentTransactionRequest) {
    if (this.failMode === 'not_configured') {
      throw new BookingsError(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Dịch vụ thanh toán chưa được cấu hình kết nối nội bộ.',
      );
    }
    if (this.failMode === 'upstream_error') {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Không thể kết nối dịch vụ thanh toán.',
      );
    }
    this.createdRequests.push(input);
    const existing = Array.from(this.transactions.values()).find(
      (t) => t.bookingRef === input.bookingRef && t.status === 'pending',
    );
    if (existing) {
      return { fresh: false, response: { data: existing } };
    }
    const id = randomUUID();
    const record: PaymentTransactionResponse['data'] = {
      paymentTransactionId: id,
      bookingRef: input.bookingRef,
      amountVnd: input.amountVnd,
      currency: 'VND',
      status: 'pending',
      checkoutUrl: `http://localhost:8080/payments?bookingRef=${encodeURIComponent(input.bookingRef)}`,
      expiresAtIso: input.expiresAtIso,
    };
    this.transactions.set(id, record);
    return { fresh: true, response: { data: record } };
  }

  async getTransaction(paymentTransactionId: string) {
    if (this.failMode === 'not_configured') {
      throw new BookingsError(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Dịch vụ thanh toán chưa được cấu hình.',
      );
    }
    if (this.failMode === 'upstream_error') {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Không thể kết nối dịch vụ thanh toán.',
      );
    }
    const found = this.transactions.get(paymentTransactionId);
    return found ? { data: { ...found } } : null;
  }

  readonly refunds = new Map<
    string,
    { refundId: string; amountVnd: number; reason: string; key: string }
  >();

  async refundTransaction(
    paymentTransactionId: string,
    input: import('@skycinema/contracts').PaymentRefundRequest,
    idempotencyKey: string,
  ) {
    if (this.failMode === 'not_configured') {
      throw new BookingsError(
        503,
        'PAYMENT_NOT_CONFIGURED',
        'Dịch vụ thanh toán chưa được cấu hình.',
      );
    }
    if (this.failMode === 'upstream_error') {
      throw new BookingsError(
        502,
        'PAYMENT_SERVICE_ERROR',
        'Không thể kết nối dịch vụ thanh toán.',
      );
    }
    const existing = this.refunds.get(idempotencyKey);
    if (existing) {
      return {
        data: {
          refundId: existing.refundId,
          paymentId: paymentTransactionId,
          amountVnd: existing.amountVnd,
          reason: input.reason,
          status: 'succeeded' as const,
          completedAtIso: new Date().toISOString(),
        },
      };
    }
    const tx = this.transactions.get(paymentTransactionId);
    const amountVnd = input.amountVnd ?? tx?.amountVnd ?? 100_000;
    const refundId = randomUUID();
    this.refunds.set(idempotencyKey, {
      refundId,
      amountVnd,
      reason: input.reason,
      key: idempotencyKey,
    });
    return {
      data: {
        refundId,
        paymentId: paymentTransactionId,
        amountVnd,
        reason: input.reason,
        status: 'succeeded' as const,
        completedAtIso: new Date().toISOString(),
      },
    };
  }
}

export async function createGuestBookingViaApi(
  app: ReturnType<typeof createApp>,
  seatIds: string[] = ['seat-A1'],
  combos: Array<{ comboId: string; quantity: number }> = [],
  showtimeId = 'demo-showtime-01',
) {
  const holdRes = await request(app)
    .post(`/api/v1/showtimes/${showtimeId}/holds`)
    .send({ seatIds });
  expect(holdRes.status).toBe(201);
  const guestCookie = extractCookie(holdRes, 'sky_guest_session');
  const holdData = createSeatHoldResponseSchema.parse(holdRes.body).data;

  const bookingRes = await request(app)
    .post('/api/v1/bookings')
    .set('Cookie', guestCookie)
    .send({
      holdId: holdData.holdId,
      customerName: 'Nguyễn Văn An',
      customerEmail: 'an.nguyen@skycinema.vn',
      customerPhone: '0901234567',
      combos,
    });
  expect(bookingRes.status).toBe(201);
  const booking = bookingDetailResponseSchema.parse(bookingRes.body).data;
  return { guestCookie, holdData, booking };
}
