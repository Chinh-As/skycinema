import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  bookingDetailResponseSchema,
  lookupBookingResponseSchema,
  paymentTransactionResponseSchema,
} from '@skycinema/contracts';
import { signPaymentCallback } from '@skycinema/contracts/payment-signature';
import { createApp } from '../services/core/src/app';
import { BookingAudienceService } from '../services/core/src/modules/bookings/booking-audience.service';
import { PgBookingsRepository } from '../services/core/src/modules/bookings/bookings.repository';
import { SeededComboCatalogProvider } from '../services/core/src/modules/bookings/combo-catalog-provider';
import { SeededSeatLayoutProvider } from '../services/core/src/modules/bookings/seat-layout-provider';
import {
  CALLBACK_SECRET,
  FakePaymentServiceClient,
  createGuestBookingViaApi,
  extractCookie,
} from './helpers/bookings-payment-test-helper';
import { InMemoryBookingsRepository } from './helpers/core-db-test-helper';

function createLockWaitMockDb(options: {
  initialNowMs: number;
  holdExpiresAtMs: number;
  bookingRow?: Record<string, unknown>;
  holdRow?: Record<string, unknown>;
  advanceMsOnForUpdate: number;
}) {
  let clockMs = options.initialNowMs;
  const updates: Array<{ table: string; data: Record<string, unknown> }> = [];
  const inserts: Array<{ table: string; data: unknown }> = [];

  const trxFn = ((table: string) => {
    let isForUpdate = false;
    const builder: Record<string, unknown> = {
      where: () => builder,
      whereRaw: () => builder,
      andWhere: () => builder,
      leftJoin: () => builder,
      orderBy: () => builder,
      select: async () => [],
      forUpdate: () => {
        isForUpdate = true;
        return builder;
      },
      first: async () => {
        if (table === 'booking_payment_events') {
          return undefined;
        }
        if (isForUpdate) {
          clockMs += options.advanceMsOnForUpdate;
        }
        if (table === 'bookings') {
          return options.bookingRow ? { ...options.bookingRow } : undefined;
        }
        if (table === 'seat_holds') {
          return options.holdRow ? { ...options.holdRow } : undefined;
        }
        return undefined;
      },
      update: async (data: Record<string, unknown>) => {
        updates.push({ table, data });
        return 1;
      },
      insert: (data: unknown) => {
        inserts.push({ table, data });
        const result = Promise.resolve([]);
        return Object.assign(result, {
          onConflict: () => ({ ignore: () => result }),
        });
      },
    };
    return builder;
  }) as unknown as Knex.Transaction;

  (trxFn as unknown as { raw: Knex['raw'] }).raw = (async (sql: string) => {
    if (sql.includes('clock_timestamp()')) {
      return { rows: [{ server_now: new Date(clockMs) }] };
    }
    return { rows: [] };
  }) as unknown as Knex['raw'];

  const db = {
    transaction: async <T>(cb: (trx: Knex.Transaction) => Promise<T>) =>
      cb(trxFn),
  } as unknown as Knex;

  return { db, updates, inserts };
}

describe('PgBookingsRepository post-lock clock_timestamp (lock-wait TOCTOU)', () => {
  it('expires booking and requires refund when callback waits on row lock past hold_expires_at', async () => {
    const t0 = Date.UTC(2026, 11, 14, 10, 0, 0);
    const holdExpiresAt = new Date(t0 + 5_000);
    const bookingId = randomUUID();
    const mock = createLockWaitMockDb({
      initialNowMs: t0,
      holdExpiresAtMs: holdExpiresAt.getTime(),
      advanceMsOnForUpdate: 10_000,
      bookingRow: {
        id: bookingId,
        booking_code: 'SKC-20261214-LOCKWAIT',
        showtime_id: 'demo-showtime-01',
        status: 'pending_payment',
        hold_expires_at: holdExpiresAt,
        total_vnd: 95_000,
      },
    });

    const repo = new PgBookingsRepository(mock.db);
    const ack = await repo.handlePaymentCallbackAtomic({
      paymentTransactionId: 'tx-lock-1',
      bookingRef: 'SKC-20261214-LOCKWAIT',
      paymentEventId: 'evt-lock-1',
      status: 'succeeded',
      amountVnd: 95_000,
      confirmedAtIso: new Date(t0 + 1_000).toISOString(),
    });

    expect(ack.bookingStatus).toBe('expired');
    expect(ack.outcome).toBe('late_payment_refund_required');
    expect(ack.refundRequired).toBe(true);
    expect(
      mock.updates.some(
        (u) => u.table === 'bookings' && u.data.status === 'expired',
      ),
    ).toBe(true);
    expect(
      mock.updates.some(
        (u) => u.table === 'bookings' && u.data.status === 'confirmed',
      ),
    ).toBe(false);
  });

  it('expires pending booking in findBookingByIdOrCode and lookupBookingByCodeAndEmail when lock wait passes hold_expires_at', async () => {
    const t0 = Date.UTC(2026, 11, 14, 10, 0, 0);
    const holdExpiresAt = new Date(t0 + 5_000);
    const baseRow = {
      id: randomUUID(),
      booking_code: 'SKC-20261214-LOOKUP',
      showtime_id: 'demo-showtime-01',
      user_id: null,
      guest_session_hash: 'hash-1',
      customer_name: 'Nguyen Van A',
      customer_email: 'a@skycinema.vn',
      customer_phone: '0901234567',
      seats_subtotal_vnd: 95_000,
      combos_subtotal_vnd: 0,
      total_vnd: 95_000,
      status: 'pending_payment',
      hold_expires_at: holdExpiresAt,
      confirmed_at: null,
      cancelled_at: null,
      expired_at: null,
      created_at: new Date(t0 - 60_000),
      payment_transaction_ref: null,
    };

    const mockFind = createLockWaitMockDb({
      initialNowMs: t0,
      holdExpiresAtMs: holdExpiresAt.getTime(),
      advanceMsOnForUpdate: 10_000,
      bookingRow: baseRow,
    });
    const found = await new PgBookingsRepository(
      mockFind.db,
    ).findBookingByIdOrCode(baseRow.booking_code);
    expect(found?.status).toBe('expired');

    const mockLookup = createLockWaitMockDb({
      initialNowMs: t0,
      holdExpiresAtMs: holdExpiresAt.getTime(),
      advanceMsOnForUpdate: 10_000,
      bookingRow: baseRow,
    });
    const lookedUp = await new PgBookingsRepository(
      mockLookup.db,
    ).lookupBookingByCodeAndEmail(baseRow.booking_code, 'a@skycinema.vn');
    expect(lookedUp?.status).toBe('expired');
  });

  it('rejects createBookingFromHold with HOLD_EXPIRED when lock wait passes hold expires_at', async () => {
    const t0 = Date.UTC(2026, 11, 14, 10, 0, 0);
    const holdExpiresAt = new Date(t0 + 5_000);
    const holdId = randomUUID();
    const mock = createLockWaitMockDb({
      initialNowMs: t0,
      holdExpiresAtMs: holdExpiresAt.getTime(),
      advanceMsOnForUpdate: 10_000,
      holdRow: {
        id: holdId,
        showtime_id: 'demo-showtime-01',
        holder_type: 'guest',
        user_id: null,
        guest_session_hash: 'guest-hash-1',
        status: 'active',
        expires_at: holdExpiresAt,
      },
    });

    const repo = new PgBookingsRepository(mock.db);
    await expect(
      repo.createBookingFromHold({
        holdId,
        startsAt: new Date(t0 + 2 * 60 * 60_000),
        showtimeSnapshot: {
          showtimeId: 'demo-showtime-01',
          movieId: 'movie-dao-pho-piano',
          movieTitle: 'Đào, Phở và Piano',
          ageRating: 'T13',
          formatLabel: '2D Phụ đề',
          cinemaId: 'cinema-nguyen-trai',
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 03',
          startsAtIso: new Date(t0 + 2 * 60 * 60_000).toISOString(),
        },
        context: {
          auth: null,
          guestSessionHash: 'guest-hash-1',
          lookupBookingIds: [],
          primaryActor: {
            holderType: 'guest',
            guestSessionHash: 'guest-hash-1',
          },
        },
        customerName: 'Nguyen Van A',
        customerEmail: 'a@skycinema.vn',
        customerPhone: '0901234567',
        combos: [],
      }),
    ).rejects.toMatchObject({ code: 'HOLD_EXPIRED', status: 409 });
  });

  it('clears guest_session_hash when an authenticated user claims a guest hold', async () => {
    const t0 = Date.UTC(2026, 11, 14, 10, 0, 0);
    const holdExpiresAt = new Date(t0 + 60_000);
    const holdId = randomUUID();
    const bookingId = randomUUID();
    const customerId = randomUUID();
    const inserts: Array<{ table: string; data: unknown }> = [];

    const trxFn = ((table: string) => {
      const builder: Record<string, unknown> = {
        where: () => builder,
        andWhere: () => builder,
        orderBy: () => builder,
        forUpdate: () => builder,
        first: async () =>
          table === 'seat_holds'
            ? {
                id: holdId,
                showtime_id: 'demo-showtime-01',
                holder_type: 'guest',
                user_id: null,
                guest_session_hash: 'guest-hash-1',
                status: 'active',
                expires_at: holdExpiresAt,
              }
            : undefined,
        select: async () =>
          table === 'seat_hold_items'
            ? [
                {
                  seat_id: 'seat-A1',
                  seat_code: 'A1',
                  seat_type: 'standard',
                  seat_count: 1,
                  unit_price_vnd: 75_000,
                },
              ]
            : [],
        update: async () => 1,
        insert: (data: unknown) => {
          inserts.push({ table, data });
          const result = Promise.resolve([{ id: bookingId }]);
          return Object.assign(result, {
            returning: async () => [{ id: bookingId }],
          });
        },
      };
      return builder;
    }) as unknown as Knex.Transaction;
    (trxFn as unknown as { raw: Knex['raw'] }).raw = (async (sql: string) => {
      if (sql.includes('clock_timestamp()')) {
        return { rows: [{ server_now: new Date(t0) }] };
      }
      return { rows: [] };
    }) as unknown as Knex['raw'];
    const db = {
      transaction: async <T>(cb: (trx: Knex.Transaction) => Promise<T>) =>
        cb(trxFn),
    } as unknown as Knex;

    const result = await new PgBookingsRepository(db).createBookingFromHold({
      holdId,
      startsAt: new Date(t0 + 2 * 60 * 60_000),
      showtimeSnapshot: {
        showtimeId: 'demo-showtime-01',
        movieId: 'movie-dao-pho-piano',
        movieTitle: 'Đào, Phở và Piano',
        ageRating: 'T13',
        formatLabel: '2D Phụ đề',
        cinemaId: 'cinema-nguyen-trai',
        cinemaName: 'SkyCinema Nguyễn Trãi',
        roomName: 'Phòng 03',
        startsAtIso: new Date(t0 + 2 * 60 * 60_000).toISOString(),
      },
      context: {
        auth: { userId: customerId, role: 'customer', cinemaIds: [] },
        guestSessionHash: 'guest-hash-1',
        lookupBookingIds: [],
        primaryActor: { holderType: 'user', userId: customerId },
      },
      customerName: 'Thành Viên Mới',
      customerEmail: 'member@skycinema.vn',
      customerPhone: '0912345678',
      combos: [],
    });

    const bookingInsert = inserts.find((entry) => entry.table === 'bookings');
    expect(bookingInsert?.data).toMatchObject({
      user_id: customerId,
      guest_session_hash: null,
    });
    expect(result.userId).toBe(customerId);
    expect(result.guestSessionHash).toBeNull();
  });
});

describe('Historical showtime snapshot & fallback for issued tickets', () => {
  it('returns 200 on detail, lookup, and payment status after showtime stops selling or starts', async () => {
    const baseProvider = new SeededSeatLayoutProvider();
    let showtimeAvailable = true;
    const revocableLayoutProvider = {
      async getShowtimeLayout(showtimeId: string) {
        if (!showtimeAvailable) return null;
        return baseProvider.getShowtimeLayout(showtimeId);
      },
    };
    const repo = new InMemoryBookingsRepository();
    const paymentClient = new FakePaymentServiceClient();
    const app = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: revocableLayoutProvider,
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentServiceClient: paymentClient,
      paymentCallbackSecret: CALLBACK_SECRET,
      lookupRateLimitMax: 100,
    });

    const { guestCookie, booking } = await createGuestBookingViaApi(app);

    const txRes = await request(app)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(txRes.status).toBe(201);
    const txId = paymentTransactionResponseSchema.parse(txRes.body).data
      .paymentTransactionId;

    const rawCb = JSON.stringify({
      paymentTransactionId: txId,
      bookingRef: booking.bookingCode,
      paymentEventId: `evt-hist-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const sig = signPaymentCallback(
      rawCb,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const cbRes = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', sig.timestampHeader)
      .set('X-Payment-Signature', sig.signatureHeader)
      .send(rawCb);
    expect(cbRes.status).toBe(200);

    // Simulate showtime stopping sales or starting -> seat-layout API returns 404 (null)
    showtimeAvailable = false;

    const detailRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', guestCookie);
    expect(detailRes.status).toBe(200);
    const detail = bookingDetailResponseSchema.parse(detailRes.body).data;
    expect(detail.status).toBe('confirmed');
    expect(detail.ticket?.ticketCode).toMatch(/^TKT-/);
    expect(detail.showtime.movieTitle).toBe(booking.showtime.movieTitle);

    const lookupRes = await request(app).post('/api/v1/bookings/lookup').send({
      bookingCode: booking.bookingCode,
      email: 'an.nguyen@skycinema.vn',
    });
    expect(lookupRes.status).toBe(200);
    const summary = lookupBookingResponseSchema.parse(lookupRes.body).data;
    expect(summary.movieTitle).toBe(booking.showtime.movieTitle);
    const lookupCookie = extractCookie(lookupRes, 'sky_booking_lookup');

    const maskedDetailRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', lookupCookie);
    expect(maskedDetailRes.status).toBe(200);
    expect(
      bookingDetailResponseSchema.parse(maskedDetailRes.body).data.visibility,
    ).toBe('masked');

    const paymentStatusRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}/payments/${txId}`)
      .set('Cookie', guestCookie);
    expect(paymentStatusRes.status).toBe(200);
  });

  it('falls back to historical showtime query for legacy bookings without showtimeSnapshot', async () => {
    const baseProvider = new SeededSeatLayoutProvider();
    let showtimeAvailable = true;
    const revocableLayoutProvider = {
      async getShowtimeLayout(showtimeId: string) {
        if (!showtimeAvailable) return null;
        return baseProvider.getShowtimeLayout(showtimeId);
      },
    };
    const repo = new InMemoryBookingsRepository();
    const app = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: revocableLayoutProvider,
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentServiceClient: new FakePaymentServiceClient(),
      paymentCallbackSecret: CALLBACK_SECRET,
      lookupRateLimitMax: 100,
    });

    const { guestCookie, booking } = await createGuestBookingViaApi(app);
    repo.clearBookingShowtimeSnapshotForTest(booking.id, {
      ...booking.showtime,
    });
    showtimeAvailable = false;

    const detailRes = await request(app)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', guestCookie);
    expect(detailRes.status).toBe(200);
    expect(
      bookingDetailResponseSchema.parse(detailRes.body).data.showtime
        .cinemaName,
    ).toBe(booking.showtime.cinemaName);

    const lookupRes = await request(app).post('/api/v1/bookings/lookup').send({
      bookingCode: booking.bookingCode,
      email: 'an.nguyen@skycinema.vn',
    });
    expect(lookupRes.status).toBe(200);
  });
});

describe('Refund amount hydration, outbox snapshot, and wrong-cinema privacy', () => {
  it('hydrates refundAmountVnd from total_vnd when refund_status is active', async () => {
    const t0 = Date.UTC(2026, 11, 14, 10, 0, 0);
    const mock = createLockWaitMockDb({
      initialNowMs: t0,
      holdExpiresAtMs: t0 + 60_000,
      advanceMsOnForUpdate: 0,
      bookingRow: {
        id: randomUUID(),
        booking_code: 'SKC-20261214-REFUND',
        showtime_id: 'demo-showtime-01',
        user_id: null,
        guest_session_hash: 'hash-1',
        customer_name: 'Nguyen Van A',
        customer_email: 'a@skycinema.vn',
        customer_phone: '0901234567',
        seats_subtotal_vnd: 95_000,
        combos_subtotal_vnd: 0,
        total_vnd: 95_000,
        status: 'cancelled',
        refund_status: 'pending',
        hold_expires_at: new Date(t0 + 60_000),
        confirmed_at: null,
        cancelled_at: new Date(t0),
        expired_at: null,
        created_at: new Date(t0 - 60_000),
        payment_transaction_ref: 'tx-1',
      },
    });
    const found = await new PgBookingsRepository(mock.db).findBookingByIdOrCode(
      'SKC-20261214-REFUND',
    );
    expect(found?.refundStatus).toBe('pending');
    expect(found?.refundAmountVnd).toBe(95_000);
  });

  it('populates booking_ticket outbox payload from showtime_snapshot', async () => {
    const t0 = Date.UTC(2026, 11, 14, 10, 0, 0);
    const snapshot = {
      showtimeId: 'demo-showtime-01',
      movieId: 'movie-1',
      movieTitle: 'Đào, Phở và Piano',
      ageRating: 'T13',
      formatLabel: '2D',
      cinemaId: 'cinema-1',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 03',
      startsAtIso: '2026-12-20T12:00:00.000Z',
    };
    const inserts: Array<{ table: string; data: unknown }> = [];
    const trxFn = ((table: string) => {
      const builder: Record<string, unknown> = {
        where: () => builder,
        whereRaw: () => builder,
        andWhere: () => builder,
        orderBy: () => builder,
        forUpdate: () => builder,
        select: async () =>
          table === 'booking_seats'
            ? [{ id: 'bs-1', seat_code: 'A1', seat_count: 1 }]
            : [],
        first: async () =>
          table === 'booking_payment_events'
            ? undefined
            : table === 'bookings'
              ? {
                  id: 'booking-1',
                  booking_code: 'SKC-20261214-SNAP',
                  showtime_id: 'demo-showtime-01',
                  showtime_snapshot: JSON.stringify(snapshot),
                  customer_email: 'a@skycinema.vn',
                  status: 'pending_payment',
                  refund_status: 'none',
                  hold_expires_at: new Date(t0 + 60_000),
                  total_vnd: 95_000,
                }
              : undefined,
        update: async () => 1,
        insert: (data: unknown) => {
          inserts.push({ table, data });
          const p = Promise.resolve([]);
          return Object.assign(p, {
            onConflict: () => ({ ignore: () => p }),
          });
        },
      };
      return builder;
    }) as unknown as Knex.Transaction;
    (trxFn as unknown as { raw: Knex['raw'] }).raw = (async () => ({
      rows: [{ server_now: new Date(t0) }],
    })) as unknown as Knex['raw'];
    const db = {
      transaction: async <T>(cb: (trx: Knex.Transaction) => Promise<T>) =>
        cb(trxFn),
    } as unknown as Knex;

    await new PgBookingsRepository(db).handlePaymentCallbackAtomic({
      paymentTransactionId: 'tx-snap-1',
      bookingRef: 'SKC-20261214-SNAP',
      paymentEventId: 'evt-snap-1',
      status: 'succeeded',
      amountVnd: 95_000,
      confirmedAtIso: new Date(t0).toISOString(),
    });

    const outboxInsert = inserts.find(
      (entry) => entry.table === 'core_notification_outbox',
    );
    expect(outboxInsert).toBeDefined();
    const payload = JSON.parse(
      String((outboxInsert!.data as { payload: string }).payload),
    );
    expect(payload).toMatchObject({
      movieTitle: snapshot.movieTitle,
      cinemaName: snapshot.cinemaName,
      roomName: snapshot.roomName,
      startsAtIso: snapshot.startsAtIso,
    });
  });

  function createValidationMockDb(ticket: Record<string, unknown>) {
    return ((table: string) => {
      const builder: Record<string, unknown> = {
        join: () => builder,
        joinRaw: () => builder,
        leftJoin: () => builder,
        whereRaw: () => builder,
        first: async () => (table.startsWith('tickets') ? ticket : undefined),
      };
      return builder;
    }) as unknown as Knex;
  }

  function createAudienceService(db: Knex) {
    return new BookingAudienceService(db, {
      async getShowtimeLayout() {
        return {
          layout: {
            showtimeId: 'show-1',
            movieId: 'movie-1',
            movieTitle: 'Movie',
            ageRating: 'P',
            formatLabel: '2D',
            durationMinutes: 100,
            cinemaId: 'cinema-a',
            cinemaName: 'Cinema A',
            roomName: 'Room 1',
            startsAtIso: '2099-01-01T10:00:00.000Z',
            rows: [],
            seats: [],
          },
          source: 'cinemas_api' as const,
        };
      },
    });
  }

  it('hides ticket preview when validateTicket hits WRONG_CINEMA', async () => {
    const db = createValidationMockDb({
      ticketId: 't-1',
      ticketCode: 'TKT-OTHER',
      ticketStatus: 'valid',
      bookingId: 'b-1',
      bookingCode: 'SKC-OTHER',
      customerName: 'Secret Guest',
      bookingStatus: 'confirmed',
      showtimeId: 'show-2',
      cinemaId: 'cinema-b',
      seatCode: 'A1',
      checkedInAt: null,
    });
    const service = createAudienceService(db);
    const res = await service.validateTicket('show-1', 'tkt-other', {
      userId: 'staff-1',
      role: 'staff',
      cinemaIds: ['cinema-a'],
    });
    expect(res).toEqual({
      valid: false,
      reasonCode: 'WRONG_CINEMA',
      ticket: null,
    });
  });

  it('hides preview for cross-cinema tickets in unpaid, voided, and used states', async () => {
    const cases = [
      {
        ticketStatus: 'valid',
        bookingStatus: 'pending_payment',
        checkedInAt: null,
      },
      {
        ticketStatus: 'voided',
        bookingStatus: 'confirmed',
        checkedInAt: null,
      },
      {
        ticketStatus: 'used',
        bookingStatus: 'confirmed',
        checkedInAt: '2099-01-01T10:05:00.000Z',
      },
    ];
    for (const state of cases) {
      const db = createValidationMockDb({
        ticketId: 't-other',
        ticketCode: `TKT-${state.ticketStatus}`,
        bookingId: 'b-other',
        bookingCode: 'SKC-OTHER',
        customerName: 'Secret Guest',
        showtimeId: 'show-2',
        cinemaId: 'cinema-b',
        seatCode: 'A1',
        ...state,
      });
      const service = createAudienceService(db);
      const res = await service.validateTicket(
        'show-1',
        `tkt-${state.ticketStatus}`,
        {
          userId: 'staff-1',
          role: 'staff',
          cinemaIds: ['cinema-a'],
        },
      );
      expect(res).toEqual({
        valid: false,
        reasonCode: 'WRONG_CINEMA',
        ticket: null,
      });
    }
  });

  it('returns WRONG_SHOWTIME preview for a valid ticket in the same cinema', async () => {
    const db = createValidationMockDb({
      ticketId: 't-same',
      ticketCode: 'TKT-SAME',
      ticketStatus: 'valid',
      bookingId: 'b-same',
      bookingCode: 'SKC-SAME',
      customerName: 'Same Cinema Guest',
      bookingStatus: 'confirmed',
      showtimeId: 'show-2',
      cinemaId: 'cinema-a',
      seatCode: 'A1',
      checkedInAt: null,
    });
    const service = createAudienceService(db);
    const res = await service.validateTicket('show-1', 'tkt-same', {
      userId: 'staff-1',
      role: 'staff',
      cinemaIds: ['cinema-a'],
    });
    expect(res).toEqual({
      valid: false,
      reasonCode: 'WRONG_SHOWTIME',
      ticket: {
        ticketCode: 'TKT-SAME',
        bookingCode: 'SKC-SAME',
        customerName: 'Same Cinema Guest',
        seatCodes: ['A1'],
        ticketStatus: 'valid',
      },
    });
  });
});
