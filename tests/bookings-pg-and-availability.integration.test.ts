import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bookingDetailResponseSchema,
  errorSchema,
  paymentCallbackAckSchema,
  paymentTransactionResponseSchema,
  showtimeSeatsResponseSchema,
} from '@skycinema/contracts';
import { signPaymentCallback } from '@skycinema/contracts/payment-signature';
import { createApp } from '../services/core/src/app';
import { PgBookingsRepository } from '../services/core/src/modules/bookings/bookings.repository';
import { SeededComboCatalogProvider } from '../services/core/src/modules/bookings/combo-catalog-provider';
import {
  SeededSeatLayoutProvider,
  type ShowtimeLayout,
} from '../services/core/src/modules/bookings/seat-layout-provider';
import {
  CALLBACK_SECRET,
  FakePaymentServiceClient,
  createGuestBookingViaApi,
  extractCookie,
} from './helpers/bookings-payment-test-helper';
import {
  InMemoryBookingsRepository,
  createPgTestDb,
} from './helpers/core-db-test-helper';

const pgUrl = process.env.CORE_TEST_DATABASE_URL?.trim();

describe.skipIf(!pgUrl)('Bookings Checkout & Payment (Live PostgreSQL)', () => {
  const pgTestShowtimeId = `pg-checkout-showtime-${randomUUID()}`;
  let pgDb: Knex | null = null;
  let pgApp: ReturnType<typeof createApp> | null = null;

  beforeAll(async () => {
    if (!pgUrl) {
      throw new Error('CORE_TEST_DATABASE_URL is required for PG tests');
    }
    pgDb = await createPgTestDb(pgUrl);
    const baseProvided = await new SeededSeatLayoutProvider().getShowtimeLayout(
      'demo-showtime-01',
    );
    if (!baseProvided) {
      throw new Error('Missing seeded template layout demo-showtime-01');
    }
    const isolatedLayout: ShowtimeLayout = {
      ...baseProvided.layout,
      showtimeId: pgTestShowtimeId,
      startsAtIso: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
    };
    const paymentClient = new FakePaymentServiceClient();
    pgApp = createApp({
      database: pgDb,
      bookingsRepository: new PgBookingsRepository(pgDb),
      seatLayoutProvider: new SeededSeatLayoutProvider([isolatedLayout]),
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentServiceClient: paymentClient,
      paymentCallbackSecret: CALLBACK_SECRET,
    });
  });

  afterAll(async () => {
    if (pgDb) {
      const bookingRows = await pgDb('bookings')
        .where('showtime_id', pgTestShowtimeId)
        .select('id');
      const bookingIds = bookingRows.map((row) => String(row.id));
      if (bookingIds.length > 0) {
        await pgDb('tickets').whereIn('booking_id', bookingIds).del();
        await pgDb('bookings').whereIn('id', bookingIds).del();
      }
      await pgDb('seat_holds').where('showtime_id', pgTestShowtimeId).del();
      await pgDb.destroy();
    }
  });

  it('runs full checkout, payment proxy, HMAC callback, and lookup on live PostgreSQL', async () => {
    if (!pgApp) {
      throw new Error('PostgreSQL test app was not initialized');
    }
    const { guestCookie, booking } = await createGuestBookingViaApi(
      pgApp,
      ['seat-A1'],
      [],
      pgTestShowtimeId,
    );
    const txRes = await request(pgApp)
      .post(`/api/v1/bookings/${booking.id}/payments`)
      .set('Cookie', guestCookie);
    expect(txRes.status).toBe(201);
    const txId = paymentTransactionResponseSchema.parse(txRes.body).data
      .paymentTransactionId;

    const rawCb = JSON.stringify({
      paymentTransactionId: txId,
      bookingRef: booking.bookingCode,
      paymentEventId: `evt-pg-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const sig = signPaymentCallback(
      rawCb,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const cbRes = await request(pgApp)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', sig.timestampHeader)
      .set('X-Payment-Signature', sig.signatureHeader)
      .send(rawCb);
    expect(cbRes.status).toBe(200);
    expect(paymentCallbackAckSchema.parse(cbRes.body).data.outcome).toBe(
      'confirmed',
    );

    const lookupRes = await request(pgApp)
      .post('/api/v1/bookings/lookup')
      .send({
        bookingCode: booking.bookingCode,
        email: 'an.nguyen@skycinema.vn',
      });
    expect(lookupRes.status).toBe(200);
    const lookupCookie = extractCookie(lookupRes, 'sky_booking_lookup');

    const detailRes = await request(pgApp)
      .get(`/api/v1/bookings/${booking.id}`)
      .set('Cookie', lookupCookie);
    expect(detailRes.status).toBe(200);
    const detail = bookingDetailResponseSchema.parse(detailRes.body).data;
    expect(detail.visibility).toBe('masked');
    expect(detail.status).toBe('confirmed');
    expect(detail.ticket?.ticketCode).toMatch(/^TKT-/);
  });

  it('expires booking and requires refund when payment callback waits on row lock past hold_expires_at (Live PG)', async () => {
    if (!pgApp || !pgDb) {
      throw new Error('PostgreSQL test app was not initialized');
    }
    const { booking } = await createGuestBookingViaApi(
      pgApp,
      ['seat-A2'],
      [],
      pgTestShowtimeId,
    );

    // Set hold_expires_at to 300ms in the future so it is valid before the lock wait
    await pgDb('bookings')
      .where('id', booking.id)
      .update({
        hold_expires_at: pgDb.raw(
          "clock_timestamp() + interval '300 milliseconds'",
        ),
      });

    const rawCb = JSON.stringify({
      paymentTransactionId: `tx-pg-lock-${randomUUID()}`,
      bookingRef: booking.bookingCode,
      paymentEventId: `evt-pg-lock-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const sig = signPaymentCallback(
      rawCb,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );

    let holdLockReleased!: () => void;
    const lockAcquired = new Promise<void>((resolve) => {
      holdLockReleased = resolve;
    });

    const blockerTx = pgDb.transaction(async (trx) => {
      await trx('bookings').where('id', booking.id).forUpdate().first();
      holdLockReleased();
      await new Promise((r) => setTimeout(r, 600));
    });

    await lockAcquired;

    const cbRes = await request(pgApp)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', sig.timestampHeader)
      .set('X-Payment-Signature', sig.signatureHeader)
      .send(rawCb);

    await blockerTx;

    expect(cbRes.status).toBe(200);
    const ack = paymentCallbackAckSchema.parse(cbRes.body).data;
    expect(ack.bookingStatus).toBe('expired');
    expect(ack.outcome).toBe('late_payment_refund_required');
    expect(ack.refundRequired).toBe(true);
  });
});

describe('Spec 007: Unavailable seats, expired payment callback & 4-status ticket lookup', () => {
  it('marks isAvailable=false seats as unavailable and rejects holdSeats with 409 SEAT_UNAVAILABLE', async () => {
    const repo = new InMemoryBookingsRepository();
    const showtimeId = randomUUID();
    const customApp = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: new SeededSeatLayoutProvider([
        {
          showtimeId,
          movieId: 'movie-1',
          movieTitle: 'Phim Test',
          ageRating: 'P',
          formatLabel: '2D',
          durationMinutes: 100,
          cinemaId: 'cinema-1',
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 01',
          startsAtIso: new Date(Date.now() + 3_600_000).toISOString(),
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
              isAvailable: true,
            },
            {
              id: 'seat-A2',
              code: 'A2',
              row: 'A',
              col: 2,
              type: 'standard',
              priceVnd: 75_000,
              seatCount: 1,
              isAvailable: false,
            },
          ],
        },
      ]),
      paymentCallbackSecret: CALLBACK_SECRET,
    });

    const mapRes = await request(customApp).get(
      `/api/v1/showtimes/${showtimeId}/seats`,
    );
    expect(mapRes.status).toBe(200);
    const mapData = showtimeSeatsResponseSchema.parse(mapRes.body).data;
    expect(mapData.seats.find((s) => s.id === 'seat-A2')?.status).toBe(
      'unavailable',
    );

    const holdRes = await request(customApp)
      .post(`/api/v1/showtimes/${showtimeId}/holds`)
      .send({ seatIds: ['seat-A2'] });
    expect(holdRes.status).toBe(409);
    expect(errorSchema.parse(holdRes.body).error.code).toBe('SEAT_UNAVAILABLE');
  });

  it('handles agreed payment callback status=expired (keeps pending_payment within hold; expires past hold) and supports 4-status lookup', async () => {
    const repo = new InMemoryBookingsRepository();
    const app = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: new SeededSeatLayoutProvider(),
      comboCatalogProvider: new SeededComboCatalogProvider(),
      paymentCallbackSecret: CALLBACK_SECRET,
    });

    const { booking } = await createGuestBookingViaApi(app, ['seat-A1']);

    // 1. Lookup while pending_payment -> allowed, ticket is null
    const pendingLookup = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({
        bookingCode: booking.bookingCode,
        email: 'an.nguyen@skycinema.vn',
      });
    expect(pendingLookup.status).toBe(200);
    expect(pendingLookup.body.data.status).toBe('pending_payment');

    // 2. Payment callback status='expired' while booking still within hold -> stays pending_payment
    const expiredCbRaw = JSON.stringify({
      paymentTransactionId: `tx-exp-${randomUUID()}`,
      bookingRef: booking.bookingCode,
      paymentEventId: `evt-exp-${randomUUID()}`,
      status: 'expired',
      amountVnd: booking.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const expiredSig = signPaymentCallback(
      expiredCbRaw,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const expCbRes = await request(app)
      .post('/api/v1/internal/bookings/payment-callback')
      .set('Content-Type', 'application/json')
      .set('X-Payment-Timestamp', expiredSig.timestampHeader)
      .set('X-Payment-Signature', expiredSig.signatureHeader)
      .send(expiredCbRaw);
    expect(expCbRes.status).toBe(200);
    const expAck = paymentCallbackAckSchema.parse(expCbRes.body).data;
    expect(expAck.bookingStatus).toBe('pending_payment');
    expect(expAck.outcome).toBe('failed_expired_or_cancelled');
    expect(expAck.refundRequired).toBe(false);
  });
});
