import { describe, it, expect, vi } from 'vitest';
import {
  bookingDetailDataSchema,
  bookingCancellationResponseSchema,
  createBookingRequestSchema,
  createSeatHoldRequestSchema,
  errorSchema,
  lookupBookingRequestSchema,
  paymentCallbackAckSchema,
  paymentCallbackPayloadSchema,
  paymentTransactionRequestSchema,
  paymentTransactionResponseSchema,
  scheduleListSchema,
  scheduleQuerySchema,
  staffBookingListQuerySchema,
  staffBookingListResponseSchema,
  showtimeSeatsResponseSchema,
  userBookingListQuerySchema,
  userBookingListResponseSchema,
} from '@skycinema/contracts';
import { fetchOnSaleShowtimes } from '../apps/web/src/features/bookings/seat-map-api';
import {
  signPaymentCallback,
  verifyPaymentCallbackSignature,
} from '@skycinema/contracts/payment-signature';
import {
  signLookupCookieValue,
  verifyLookupCookieValue,
} from '../services/core/src/modules/bookings/guest-session';
import {
  maskEmail,
  maskFullName,
  maskPhone,
} from '../services/core/src/modules/bookings/pii-masking';
import { HttpPaymentServiceClient } from '../services/core/src/modules/bookings/payment-client';
import {
  CinemasApiComboCatalogProvider,
  SeededComboCatalogProvider,
  createDefaultComboCatalogProvider,
} from '../services/core/src/modules/bookings/combo-catalog-provider';
import { BookingsError } from '../services/core/src/modules/bookings/bookings.errors';
import { openapi } from '../services/core/src/openapi';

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

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('accepts admission count %s', (count) => {
    expect(
      createSeatHoldRequestSchema.parse({
        seatIds: ['seat-E5'],
        expectedTicketCount: count,
      }).expectedTicketCount,
    ).toBe(count);
  });

  it.each([0, 9, -1, 1.5, '2', null])(
    'rejects invalid admission count %s',
    (count) => {
      expect(() =>
        createSeatHoldRequestSchema.parse({
          seatIds: ['seat-E5'],
          expectedTicketCount: count,
        }),
      ).toThrow();
    },
  );

  it('keeps legacy missing quantity compatible and accepts the mismatch error envelope', () => {
    expect(
      createSeatHoldRequestSchema.parse({ seatIds: ['seat-E5'] })
        .expectedTicketCount,
    ).toBeUndefined();
    expect(
      errorSchema.parse({
        error: {
          code: 'SEAT_COUNT_MISMATCH',
          message: 'Số chỗ chưa khớp số vé.',
          details: { expectedTicketCount: 2, actualTicketCount: 1 },
        },
        requestId: 'test-request',
      }).error.code,
    ).toBe('SEAT_COUNT_MISMATCH');
  });

  it('accepts per-admission tickets while retaining the singular legacy ticket alias', () => {
    const firstTicket = {
      ticketCode: 'TKT-A1',
      qrPayload: '{"v":1,"ticketCode":"TKT-A1"}',
      status: 'valid' as const,
      issuedAtIso: '2026-12-22T00:00:00.000Z',
      seatCode: 'A1',
    };
    const secondTicket = {
      ...firstTicket,
      ticketCode: 'TKT-A2',
      qrPayload: '{"v":1,"ticketCode":"TKT-A2"}',
      seatCode: 'A2',
    };
    const detail = bookingDetailDataSchema.parse({
      id: '11111111-1111-4111-8111-111111111111',
      bookingCode: 'SKC-20261222-ABCD2345',
      status: 'confirmed',
      visibility: 'full',
      showtime: {
        showtimeId: 'showtime-1',
        movieId: 'movie-1',
        movieTitle: 'Phim A',
        ageRating: 'P',
        formatLabel: '2D',
        cinemaId: 'cinema-1',
        cinemaName: 'SkyCinema',
        roomName: 'Phòng 1',
        startsAtIso: '2026-12-22T20:00:00.000Z',
      },
      seats: [
        {
          seatId: 'seat-A1',
          seatCode: 'A1',
          seatType: 'standard',
          seatCount: 1,
          unitPriceVnd: 75000,
        },
        {
          seatId: 'seat-A2',
          seatCode: 'A2',
          seatType: 'standard',
          seatCount: 1,
          unitPriceVnd: 75000,
        },
      ],
      combos: [],
      seatsSubtotalVnd: 150000,
      combosSubtotalVnd: 0,
      totalVnd: 150000,
      holdExpiresAtIso: '2026-12-22T00:05:00.000Z',
      confirmedAtIso: '2026-12-22T00:00:00.000Z',
      cancelledAtIso: null,
      expiredAtIso: null,
      serverNowIso: '2026-12-22T00:00:00.000Z',
      createdAtIso: '2026-12-22T00:00:00.000Z',
      paymentTransactionRef: 'payment-1',
      customer: {
        name: 'Nguyễn An',
        email: 'an@example.com',
        phone: '0901234567',
        nameMasked: 'N*** A***',
        emailMasked: 'an***@example.com',
        phoneMasked: '090***4567',
      },
      tickets: [firstTicket, secondTicket],
      ticket: firstTicket,
      refundStatus: 'none',
      refundAmountVnd: 0,
      statusHistory: [],
    });
    expect(detail.tickets).toEqual([firstTicket, secondTicket]);
    expect(detail.ticket).toEqual(firstTicket);
    expect(
      bookingDetailDataSchema.safeParse({
        ...detail,
        tickets: [{ ...firstTicket, unexpected: true }],
      }).success,
    ).toBe(false);
  });

  it.each(['pending', 'failed', 'refunded'] as const)(
    'validates cancellation result with separate refund status %s',
    (refundStatus) => {
      expect(
        bookingCancellationResponseSchema.parse({
          bookingId: '11111111-1111-4111-8111-111111111111',
          bookingStatus: 'cancelled',
          refundStatus,
          refundAmountVnd: 150000,
          refundId: '00000000-0000-4000-8000-000000000001',
        }).refundStatus,
      ).toBe(refundStatus);
    },
  );

  it('validates cinema-scoped staff booking lists without raw contact fields', () => {
    const response = staffBookingListResponseSchema.parse({
      data: {
        bookings: [
          {
            bookingId: '11111111-1111-4111-8111-111111111111',
            bookingCode: 'SKC-20261222-ABCD2345',
            status: 'cancelled',
            showtimeId: 'showtime-1',
            movieTitle: 'Phim A',
            cinemaId: '22222222-2222-4222-8222-222222222222',
            cinemaName: 'SkyCinema',
            roomName: 'Phòng 1',
            startsAtIso: '2026-12-22T20:00:00.000Z',
            customerNameMasked: 'N*** A***',
            seats: [
              { code: 'A1', type: 'standard', priceVnd: 75000, seatCount: 1 },
            ],
            totalVnd: 75000,
            refundStatus: 'pending',
            refundAmountVnd: 75000,
            checkInStatus: 'not_checked_in',
            statusHistory: [
              { label: 'Khách hủy đơn', atIso: '2026-12-22T10:00:00.000Z' },
            ],
          },
        ],
        cinemas: [
          {
            cinemaId: '22222222-2222-4222-8222-222222222222',
            name: 'SkyCinema',
          },
        ],
      },
    });

    expect(response.data.bookings[0]?.refundStatus).toBe('pending');
    expect(response.data.bookings[0]).not.toHaveProperty('customerEmail');
    expect(response.data.bookings[0]).not.toHaveProperty('customerEmailMasked');
    expect(response.data.bookings[0]).not.toHaveProperty('customerPhone');
    expect(
      staffBookingListResponseSchema.safeParse({
        ...response,
        data: {
          ...response.data,
          bookings: [
            { ...response.data.bookings[0], customerEmail: 'raw@example.com' },
          ],
        },
      }).success,
    ).toBe(false);
    expect(
      staffBookingListQuerySchema.safeParse({ status: 'confirmed' }).success,
    ).toBe(true);
    expect(
      staffBookingListQuerySchema.safeParse({
        status: 'confirmed',
        unknown: 'x',
      }).success,
    ).toBe(false);
  });

  it('validates the user booking list query defaults, coercion, strictness and response schema', () => {
    expect(userBookingListQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      tab: 'all',
    });
    expect(
      userBookingListQuerySchema.parse({
        page: '2',
        pageSize: '4',
        tab: 'upcoming',
      }),
    ).toEqual({ page: 2, pageSize: 4, tab: 'upcoming' });
    expect(userBookingListQuerySchema.safeParse({ extra: '1' }).success).toBe(
      false,
    );
    expect(
      userBookingListQuerySchema.safeParse({ pageSize: '999' }).success,
    ).toBe(false);
    expect(userBookingListQuerySchema.safeParse({ tab: 'bogus' }).success).toBe(
      false,
    );

    const response = userBookingListResponseSchema.parse({
      data: {
        bookings: [
          {
            bookingId: '11111111-1111-4111-8111-111111111111',
            bookingCode: 'SKC-20261222-ABCD2345',
            status: 'confirmed',
            showtimeId: 'showtime-1',
            movieTitle: 'Phim A',
            cinemaId: '22222222-2222-4222-8222-222222222222',
            cinemaName: 'SkyCinema',
            roomName: 'Phòng 1',
            startsAtIso: '2026-12-25T20:00:00.000Z',
            seats: [
              { code: 'A1', type: 'standard', priceVnd: 75000, seatCount: 1 },
            ],
            totalVnd: 75000,
            holdExpiresAtIso: null,
            createdAtIso: '2026-12-22T10:00:00.000Z',
            refundStatus: 'none',
            refundAmountVnd: 0,
          },
        ],
        counts: { upcoming: 1, history: 0 },
        pagination: { page: 1, pageSize: 4, total: 1, totalPages: 1 },
        serverNowIso: '2026-12-24T10:00:00.000Z',
      },
    });
    expect(response.data.bookings[0]?.refundStatus).toBe('none');
    expect(openapi.paths?.['/api/v1/bookings']?.get).toBeDefined();
  });

  it('masks PII consistently and signs/verifies sky_booking_lookup cookie with expiry', () => {
    expect(maskFullName('Nguyễn Anh Thái')).toBe('N*** A*** T***');
    expect(maskEmail('khachhang@skycinema.vn')).toBe('kh***@skycinema.vn');
    expect(maskPhone('0901234567')).toBe('090***4567');

    const nowSec = 1_796_630_000;
    const token = signLookupCookieValue(
      { bookingIds: ['id-1', 'id-2'], exp: nowSec + 1800 },
      secret,
    );
    expect(verifyLookupCookieValue(token, secret, nowSec + 60)).toEqual({
      bookingIds: ['id-1', 'id-2'],
      exp: nowSec + 1800,
    });
    expect(verifyLookupCookieValue(token, secret, nowSec + 1801)).toBeNull();
    expect(
      verifyLookupCookieValue(`${token}tampered`, secret, nowSec),
    ).toBeNull();

    expect(
      createBookingRequestSchema.safeParse({
        holdId: '11111111-1111-4111-8111-111111111111',
        customerName: 'Nguyễn Văn An',
        customerEmail: 'an@skycinema.vn',
        customerPhone: '0901234567',
        combos: [{ comboId: 'combo-solo', quantity: 2 }],
      }).success,
    ).toBe(true);

    expect(
      lookupBookingRequestSchema.safeParse({
        bookingCode: 'SKC-20261213-ABCD2345',
        email: 'an@skycinema.vn',
      }).success,
    ).toBe(true);
  });

  it('registers all 11 Spec 005 bookings endpoints in OpenAPI 3.1 document', () => {
    const paths = openapi.paths ?? {};
    const expectedPaths = [
      '/api/v1/showtimes/{showtimeId}/seats',
      '/api/v1/showtimes/{showtimeId}/holds',
      '/api/v1/holds/{holdId}',
      '/api/v1/bookings/combos',
      '/api/v1/bookings',
      '/api/v1/bookings/lookup',
      '/api/v1/bookings/{bookingId}',
      '/api/v1/bookings/{bookingId}/payments',
      '/api/v1/bookings/{bookingId}/payments/{paymentTransactionId}',
      '/api/v1/bookings/{bookingId}/cancel',
      '/api/v1/bookings/{bookingId}/refund-retry',
      '/api/v1/internal/bookings/payment-callback',
      '/api/v1/internal/bookings/refund-callback',
      '/api/v1/staff/bookings',
      '/api/v1/staff/showtimes',
      '/api/v1/staff/showtimes/{showtimeId}/audience',
      '/api/v1/staff/showtimes/{showtimeId}/tickets/validate',
      '/api/v1/staff/showtimes/{showtimeId}/check-ins',
    ];
    for (const p of expectedPaths) {
      expect(paths[p]).toBeDefined();
    }
    expect(paths['/api/v1/holds/{holdId}']?.get).toBeDefined();
    expect(paths['/api/v1/holds/{holdId}']?.delete).toBeDefined();
    expect(paths['/api/v1/bookings/{bookingId}/cancel']?.post).toBeDefined();
    expect(
      paths['/api/v1/bookings/{bookingId}/refund-retry']?.post,
    ).toBeDefined();
    expect(
      JSON.stringify(paths['/api/v1/showtimes/{showtimeId}/holds']?.post),
    ).toContain('SEAT_COUNT_MISMATCH');
    expect(
      JSON.stringify(paths['/api/v1/showtimes/{showtimeId}/holds']?.post),
    ).toContain('15 phút');
    expect(openapi.components?.securitySchemes).toMatchObject({
      bearerAuth: { type: 'http', scheme: 'bearer' },
      guestSessionCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'sky_guest_session',
      },
      lookupSessionCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'sky_booking_lookup',
      },
      paymentHmac: {
        type: 'apiKey',
        in: 'header',
        name: 'X-Payment-Signature',
      },
    });
  });

  it('handles HttpPaymentServiceClient configuration, success, idempotent replay, 404, 503 and error cases', async () => {
    const validPayload = {
      bookingRef: 'SKC-20261213-ABCD2345',
      amountVnd: 150_000,
      currency: 'VND' as const,
      expiresAtIso: '2026-12-13T15:05:00.000Z',
      description: 'SkyCinema SKC-20261213-ABCD2345',
      idempotencyKey: 'tx-init:SKC-20261213-ABCD2345',
    };
    const txResponse = {
      data: {
        paymentTransactionId: 'pay_tx_01J9XYZ',
        bookingRef: validPayload.bookingRef,
        amountVnd: 150_000,
        currency: 'VND',
        status: 'pending',
        checkoutUrl: 'http://localhost:8080/payments?tx=pay_tx_01J9XYZ',
        expiresAtIso: '2026-12-13T15:05:00.000Z',
      },
    };

    const unconfigured = new HttpPaymentServiceClient({
      baseUrl: '',
      secret: 'short',
    });
    await expect(
      unconfigured.createTransaction(validPayload),
    ).rejects.toMatchObject({
      status: 503,
      code: 'PAYMENT_NOT_CONFIGURED',
    });
    await expect(
      unconfigured.getTransaction('pay_tx_01J9XYZ'),
    ).rejects.toMatchObject({
      status: 503,
      code: 'PAYMENT_NOT_CONFIGURED',
    });

    const fetchCreated = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(txResponse), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const clientCreated = new HttpPaymentServiceClient({
      baseUrl: 'http://payment:3003/',
      secret,
      fetchFn: fetchCreated,
    });
    const created = await clientCreated.createTransaction(validPayload);
    expect(created.fresh).toBe(true);
    expect(created.response.data.paymentTransactionId).toBe('pay_tx_01J9XYZ');

    const fetchReplay = vi.fn<typeof fetch>().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify(txResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const clientReplay = new HttpPaymentServiceClient({
      baseUrl: 'http://payment:3003',
      secret,
      fetchFn: fetchReplay,
    });
    const replayed = await clientReplay.createTransaction(validPayload);
    expect(replayed.fresh).toBe(false);

    const fetchedTx = await clientReplay.getTransaction('pay_tx_01J9XYZ');
    expect(fetchedTx?.data.bookingRef).toBe(validPayload.bookingRef);

    const client404 = new HttpPaymentServiceClient({
      baseUrl: 'http://payment:3003',
      secret,
      fetchFn: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status: 404 })),
    });
    expect(await client404.getTransaction('missing')).toBeNull();

    const client503 = new HttpPaymentServiceClient({
      baseUrl: 'http://payment:3003',
      secret,
      fetchFn: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status: 503 })),
    });
    await expect(client503.createTransaction(validPayload)).rejects.toThrow(
      BookingsError,
    );
    await expect(
      client503.getTransaction('pay_tx_01J9XYZ'),
    ).rejects.toMatchObject({
      status: 503,
      code: 'PAYMENT_NOT_CONFIGURED',
    });

    const clientBadStatus = new HttpPaymentServiceClient({
      baseUrl: 'http://payment:3003',
      secret,
      fetchFn: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status: 500 })),
    });
    await expect(
      clientBadStatus.createTransaction(validPayload),
    ).rejects.toMatchObject({
      status: 502,
      code: 'PAYMENT_SERVICE_ERROR',
    });
    await expect(
      clientBadStatus.getTransaction('pay_tx_01J9XYZ'),
    ).rejects.toMatchObject({
      status: 502,
      code: 'PAYMENT_SERVICE_ERROR',
    });

    const clientBadJson = new HttpPaymentServiceClient({
      baseUrl: 'http://payment:3003',
      secret,
      fetchFn: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('not-json', { status: 200 })),
    });
    await expect(
      clientBadJson.createTransaction(validPayload),
    ).rejects.toMatchObject({
      status: 502,
      code: 'PAYMENT_SERVICE_ERROR',
    });
    await expect(
      clientBadJson.getTransaction('pay_tx_01J9XYZ'),
    ).rejects.toMatchObject({
      status: 502,
      code: 'PAYMENT_SERVICE_ERROR',
    });

    const clientBadSchema = new HttpPaymentServiceClient({
      baseUrl: 'http://payment:3003',
      secret,
      fetchFn: vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(JSON.stringify({ data: {} }), { status: 200 }),
        ),
    });
    await expect(
      clientBadSchema.createTransaction(validPayload),
    ).rejects.toMatchObject({
      status: 502,
      code: 'PAYMENT_SERVICE_ERROR',
    });
    await expect(
      clientBadSchema.getTransaction('pay_tx_01J9XYZ'),
    ).rejects.toMatchObject({
      status: 502,
      code: 'PAYMENT_SERVICE_ERROR',
    });

    const clientNetworkErr = new HttpPaymentServiceClient({
      baseUrl: 'http://payment:3003',
      secret,
      fetchFn: vi
        .fn<typeof fetch>()
        .mockRejectedValue(new Error('ECONNREFUSED')),
    });
    await expect(
      clientNetworkErr.createTransaction(validPayload),
    ).rejects.toMatchObject({
      status: 502,
      code: 'PAYMENT_SERVICE_ERROR',
    });
    await expect(
      clientNetworkErr.getTransaction('pay_tx_01J9XYZ'),
    ).rejects.toMatchObject({
      status: 502,
      code: 'PAYMENT_SERVICE_ERROR',
    });
  });

  it('handles CinemasApiComboCatalogProvider upstream shapes and seeded fallback', async () => {
    const fallback = new SeededComboCatalogProvider();
    const arrayProvider = new CinemasApiComboCatalogProvider(
      'http://core:3001/',
      fallback,
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: [
              {
                id: 'combo-a',
                name: 'Combo A',
                description: 'Desc A',
                priceVnd: 85_000,
                isActive: true,
              },
              {
                id: 'combo-inactive',
                name: 'Combo B',
                description: 'Desc B',
                priceVnd: 95_000,
                isActive: false,
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    const arrayRes = await arrayProvider.listActiveCombos(
      '00000000-0000-4000-8000-0000000000c1',
    );
    expect(arrayRes.source).toBe('cinemas_api');
    expect(arrayRes.combos.map((c) => c.id)).toEqual(['combo-a']);

    const wrappedProvider = new CinemasApiComboCatalogProvider(
      'http://core:3001',
      fallback,
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              combos: [
                {
                  id: 'combo-wrapped',
                  name: 'Combo Wrapped',
                  description: 'Desc W',
                  priceVnd: 99_000,
                  isActive: true,
                },
              ],
            },
          }),
          { status: 200 },
        ),
      ),
    );
    const wrappedRes = await wrappedProvider.listActiveCombos(
      '00000000-0000-4000-8000-0000000000c1',
    );
    expect(wrappedRes.source).toBe('cinemas_api');
    expect(wrappedRes.combos[0]?.id).toBe('combo-wrapped');

    const httpErrProvider = new CinemasApiComboCatalogProvider(
      'http://core:3001',
      fallback,
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(null, { status: 500 })),
    );
    expect(
      (
        await httpErrProvider.listActiveCombos(
          '00000000-0000-4000-8000-0000000000c1',
        )
      ).source,
    ).toBe('seeded_fallback');

    const badSchemaProvider = new CinemasApiComboCatalogProvider(
      'http://core:3001',
      fallback,
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response(JSON.stringify({ wrong: true }), { status: 200 }),
        ),
    );
    expect(
      (
        await badSchemaProvider.listActiveCombos(
          '00000000-0000-4000-8000-0000000000c1',
        )
      ).source,
    ).toBe('seeded_fallback');

    const throwProvider = new CinemasApiComboCatalogProvider(
      'http://core:3001',
      fallback,
      vi.fn<typeof fetch>().mockRejectedValue(new Error('timeout')),
    );
    expect(
      (
        await throwProvider.listActiveCombos(
          '00000000-0000-4000-8000-0000000000c1',
        )
      ).source,
    ).toBe('seeded_fallback');

    expect(
      createDefaultComboCatalogProvider('http://core:3001'),
    ).toBeInstanceOf(CinemasApiComboCatalogProvider);
    expect(createDefaultComboCatalogProvider()).toBeInstanceOf(
      SeededComboCatalogProvider,
    );
  });

  it('validates unavailable seat status, isAvailable field, and expired payment callback status (Spec 007)', () => {
    const cbExpired = paymentCallbackPayloadSchema.parse({
      paymentTransactionId: 'pay_tx_expired_01',
      bookingRef: 'SKC-20261218-EXP1',
      paymentEventId: 'evt_pay_expired_01',
      status: 'expired',
      amountVnd: 150_000,
      confirmedAtIso: '2026-12-18T14:00:00.000Z',
    });
    expect(cbExpired.status).toBe('expired');

    const seatMap = showtimeSeatsResponseSchema.parse({
      data: {
        showtimeId: '11111111-1111-4111-8111-111111111111',
        movieId: 'movie-1',
        movieTitle: 'Phim Test',
        ageRating: 'P',
        formatLabel: '2D',
        durationMinutes: 100,
        cinemaId: 'cinema-1',
        cinemaName: 'Rạp Test',
        roomName: 'Phòng 01',
        startsAtIso: '2026-12-20T19:30:00+07:00',
        onlineBookingClosed: false,
        serverNowIso: '2026-12-20T18:00:00+07:00',
        layoutSource: 'cinemas_api',
        rows: ['A'],
        seats: [
          {
            id: 'seat-A1',
            code: 'A1',
            row: 'A',
            col: 1,
            type: 'standard',
            priceVnd: 75_000,
            seatCount: 1,
            isAvailable: false,
            status: 'unavailable',
          },
        ],
        activeHold: null,
      },
    });
    expect(seatMap.data.seats[0]?.status).toBe('unavailable');
    expect(seatMap.data.seats[0]?.isAvailable).toBe(false);
  });

  it('sends scheduleQuerySchema-compliant params in fetchOnSaleShowtimes and parses scheduleListSchema (T014)', async () => {
    const validResponse = {
      data: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          movieId: '33333333-3333-4333-8333-333333333333',
          roomId: '44444444-4444-4444-8444-444444444444',
          cinemaId: '55555555-5555-4555-8555-555555555555',
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 01',
          movieTitle: 'Đào, Phở và Piano',
          ageRating: 'T13',
          durationMinutes: 100,
          posterUrl: null,
          startsAtIso: '2026-12-20T19:30:00+07:00',
          endsAtIso: '2026-12-20T14:10:00.000Z',
          format: '2D',
          status: 'on_sale',
          minPriceVnd: 75_000,
          onlineBookingClosed: false,
          capacityAtSale: 100,
          prices: { standard: 75_000, vip: 95_000, couple: 180_000 },
        },
      ],
      pagination: { page: 1, pageSize: 20, total: 1 },
    };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(validResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    expect(() => scheduleListSchema.parse(validResponse)).not.toThrow();
    const movieId = '33333333-3333-4333-8333-333333333333';
    const items = await fetchOnSaleShowtimes({ movieId });
    expect(items).toHaveLength(1);
    expect(items[0]?.startsAtIso).toBe('2026-12-20T19:30:00+07:00');

    const calledUrl = new URL(String(fetchSpy.mock.calls[0]?.[0]), 'http://x');
    const queryObj = Object.fromEntries(calledUrl.searchParams.entries());
    expect(queryObj).not.toHaveProperty('status');
    expect(queryObj).not.toHaveProperty('limit');
    expect(() => scheduleQuerySchema.parse(queryObj)).not.toThrow();
  });
});
