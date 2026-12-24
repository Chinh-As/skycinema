import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BookingAudienceService } from '../services/core/src/modules/bookings/booking-audience.service';
import { BookingCheckInService } from '../services/core/src/modules/bookings/booking-checkin.service';
import { SeededSeatLayoutProvider } from '../services/core/src/modules/bookings/seat-layout-provider';
import { createPgTestDb } from './helpers/core-db-test-helper';

const pgUrl = process.env.CORE_TEST_DATABASE_URL?.trim();
const requirePg =
  process.env.REQUIRE_PG_TESTS === '1' ||
  process.env.REQUIRE_PG_TESTS === 'true' ||
  process.env.CI === 'true';

describe.skipIf(!pgUrl && !requirePg)(
  'Bookings Audience & Check-In (Live PostgreSQL 17, T045)',
  () => {
    let db: Knex;
    let movieId: string;
    let cinemaAId: string;
    let cinemaBId: string;
    let roomAId: string;
    let roomBId: string;
    let showtimeAId: string;
    let showtimeA2Id: string;
    let showtimeBId: string;
    let startedShowtimeId: string;
    let staffA: { userId: string; role: 'staff'; cinemaIds: string[] };
    let admin: { userId: string; role: 'admin'; cinemaIds: string[] };
    let checkInService: BookingCheckInService;
    let audienceService: BookingAudienceService;
    const createdBookingIds: string[] = [];
    const createdHoldIds: string[] = [];

    beforeAll(async () => {
      if (!pgUrl) throw new Error('CORE_TEST_DATABASE_URL required');
      db = await createPgTestDb(pgUrl);
      movieId = randomUUID();
      cinemaAId = randomUUID();
      cinemaBId = randomUUID();
      roomAId = randomUUID();
      roomBId = randomUUID();
      showtimeAId = randomUUID();
      showtimeA2Id = randomUUID();
      showtimeBId = randomUUID();
      startedShowtimeId = randomUUID();
      staffA = { userId: randomUUID(), role: 'staff', cinemaIds: [cinemaAId] };
      admin = { userId: randomUUID(), role: 'admin', cinemaIds: [] };

      const startsAt = new Date(Date.now() + 2 * 60 * 60_000);
      const endsAt = new Date(startsAt.getTime() + 120 * 60_000);
      const startsAt2 = new Date(endsAt.getTime() + 60 * 60_000);
      const endsAt2 = new Date(startsAt2.getTime() + 120 * 60_000);
      const startedAt = new Date(Date.now() - 20 * 60_000);
      const startedEndsAt = new Date(Date.now() + 100 * 60_000);
      const suffix = movieId.slice(0, 6).toUpperCase();

      await db('movies').insert({
        id: movieId,
        title: 'Phim Soát Vé',
        duration_minutes: 120,
        release_date: '2026-12-01',
        age_rating: 'P',
        status: 'active',
      });
      await db('cinemas').insert([
        { id: cinemaAId, code: `RA-${suffix}`, name: 'Rạp A', address: 'Q1' },
        { id: cinemaBId, code: `RB-${suffix}`, name: 'Rạp B', address: 'Q3' },
      ]);
      await db('rooms').insert([
        { id: roomAId, cinema_id: cinemaAId, code: `P1-${suffix}`, name: 'P1' },
        { id: roomBId, cinema_id: cinemaBId, code: `P2-${suffix}`, name: 'P2' },
      ]);
      await db('showtimes').insert([
        {
          id: showtimeAId,
          movie_id: movieId,
          room_id: roomAId,
          starts_at: startsAt,
          ends_at: endsAt,
          format: '2D',
          status: 'draft',
        },
        {
          id: showtimeA2Id,
          movie_id: movieId,
          room_id: roomAId,
          starts_at: startsAt2,
          ends_at: endsAt2,
          format: '2D',
          status: 'draft',
        },
        {
          id: showtimeBId,
          movie_id: movieId,
          room_id: roomBId,
          starts_at: startsAt,
          ends_at: endsAt,
          format: '2D',
          status: 'draft',
        },
        {
          id: startedShowtimeId,
          movie_id: movieId,
          room_id: roomAId,
          starts_at: startedAt,
          ends_at: startedEndsAt,
          format: '2D',
          status: 'draft',
        },
      ]);
      // Trigger sets capacity_at_sale from room seats; seed 1 seat per room so on_sale constraint passes
      await db('seats').insert([
        {
          id: randomUUID(),
          room_id: roomAId,
          code: 'A1',
          row_label: 'A',
          column_number: 1,
          seat_type: 'standard',
        },
        {
          id: randomUUID(),
          room_id: roomBId,
          code: 'A1',
          row_label: 'A',
          column_number: 1,
          seat_type: 'standard',
        },
      ]);
      await db('showtimes')
        .whereIn('id', [
          showtimeAId,
          showtimeA2Id,
          showtimeBId,
          startedShowtimeId,
        ])
        .update({ status: 'on_sale', capacity_at_sale: 1 });
      await db('showtimes')
        .where({ id: startedShowtimeId })
        .update({ status: 'started' });

      const provider = new SeededSeatLayoutProvider([
        {
          showtimeId: showtimeAId,
          movieId,
          movieTitle: 'Phim Soát Vé',
          ageRating: 'P',
          formatLabel: '2D',
          durationMinutes: 120,
          cinemaId: cinemaAId,
          cinemaName: 'Rạp A',
          roomName: 'P1',
          startsAtIso: startsAt.toISOString(),
          rows: ['A'],
          seats: [],
        },
        {
          showtimeId: showtimeA2Id,
          movieId,
          movieTitle: 'Phim Soát Vé',
          ageRating: 'P',
          formatLabel: '2D',
          durationMinutes: 120,
          cinemaId: cinemaAId,
          cinemaName: 'Rạp A',
          roomName: 'P1',
          startsAtIso: startsAt2.toISOString(),
          rows: ['A'],
          seats: [],
        },
        {
          showtimeId: showtimeBId,
          movieId,
          movieTitle: 'Phim Soát Vé',
          ageRating: 'P',
          formatLabel: '2D',
          durationMinutes: 120,
          cinemaId: cinemaBId,
          cinemaName: 'Rạp B',
          roomName: 'P2',
          startsAtIso: startsAt.toISOString(),
          rows: ['A'],
          seats: [],
        },
      ]);
      audienceService = new BookingAudienceService(db, provider);
      checkInService = new BookingCheckInService(db, provider);
    });

    afterAll(async () => {
      if (createdBookingIds.length > 0) {
        await db('check_ins').whereIn('booking_id', createdBookingIds).del();
        await db('tickets').whereIn('booking_id', createdBookingIds).del();
        await db('booking_seats')
          .whereIn('booking_id', createdBookingIds)
          .del();
        await db('bookings').whereIn('id', createdBookingIds).del();
      }
      if (createdHoldIds.length > 0) {
        await db('seat_holds').whereIn('id', createdHoldIds).del();
      }
      await db('showtimes')
        .whereIn('id', [
          showtimeAId,
          showtimeA2Id,
          showtimeBId,
          startedShowtimeId,
        ])
        .del();
      await db('seats').whereIn('room_id', [roomAId, roomBId]).del();
      await db('rooms').whereIn('id', [roomAId, roomBId]).del();
      await db('cinemas').whereIn('id', [cinemaAId, cinemaBId]).del();
      await db('movies').where({ id: movieId }).del();
      await db.destroy();
    });

    async function seedTicket(opts: {
      showtimeId: string;
      bookingStatus?: 'confirmed' | 'pending_payment' | 'cancelled';
      ticketStatus?: 'valid' | 'voided' | 'used';
    }) {
      const bookingId = randomUUID();
      const seatHoldId = randomUUID();
      const seatId = randomUUID();
      const ticketCode = `SKC-CK-${randomUUID().slice(0, 10).toUpperCase()}`;
      const now = new Date();
      createdBookingIds.push(bookingId);
      createdHoldIds.push(seatHoldId);

      await db('seat_holds').insert({
        id: seatHoldId,
        showtime_id: opts.showtimeId,
        holder_type: 'guest',
        guest_session_hash: `hash-${seatHoldId}`,
        status: 'converted',
        created_at: now,
        expires_at: new Date(now.getTime() + 5 * 60_000),
      });

      await db('bookings').insert({
        id: bookingId,
        seat_hold_id: seatHoldId,
        booking_code: `SKC-B-${randomUUID().slice(0, 8).toUpperCase()}`,
        showtime_id: opts.showtimeId,
        customer_name: 'Lê An',
        customer_email: 'private@skycinema.vn',
        customer_phone: '0911222333',
        status: opts.bookingStatus ?? 'confirmed',
        seats_subtotal_vnd: 90_000,
        combos_subtotal_vnd: 0,
        total_vnd: 90_000,
        hold_expires_at: now,
        created_at: now,
        updated_at: now,
      });
      await db('booking_seats').insert({
        id: seatId,
        booking_id: bookingId,
        showtime_id: opts.showtimeId,
        seat_id: `seat-${seatId.slice(0, 8)}`,
        seat_code: `A${(createdBookingIds.length % 9) + 1}`,
        seat_type: 'standard',
        seat_count: 1,
        unit_price_vnd: 90_000,
        is_active: true,
      });
      await db('tickets').insert({
        id: randomUUID(),
        booking_id: bookingId,
        booking_seat_id: seatId,
        ticket_code: ticketCode,
        qr_payload: JSON.stringify({ v: 1, ticketCode }),
        status: opts.ticketStatus ?? 'valid',
        issued_at: now,
      });
      return { bookingId, ticketCode };
    }

    it('returns privacy-safe audience rows and enforces staff cinema scope vs admin access', async () => {
      const { ticketCode } = await seedTicket({ showtimeId: showtimeAId });

      const rows = await audienceService.getAudience(showtimeAId, staffA);
      const match = rows.find((r) => r.ticketCode === ticketCode);
      expect(match).toBeDefined();
      expect(match).not.toHaveProperty('email');
      expect(match).not.toHaveProperty('phone');
      expect(match).not.toHaveProperty('customerEmail');
      expect(match).not.toHaveProperty('customerPhone');

      // Staff A cannot view Cinema B
      await expect(
        audienceService.getAudience(showtimeBId, staffA),
      ).rejects.toMatchObject({ status: 403 });

      // Admin can view Cinema B
      await expect(
        audienceService.getAudience(showtimeBId, admin),
      ).resolves.toBeInstanceOf(Array);
    });

    it('lists masked booking summaries and applies assigned-cinema filters', async () => {
      const cinemaABooking = await seedTicket({ showtimeId: showtimeAId });
      const cinemaBBooking = await seedTicket({ showtimeId: showtimeBId });

      const staffResult = await audienceService.getStaffBookings({}, staffA);
      expect(staffResult.cinemas.map((cinema) => cinema.cinemaId)).toEqual([
        cinemaAId,
      ]);
      expect(
        staffResult.bookings.map((booking) => booking.bookingId),
      ).toContain(cinemaABooking.bookingId);
      expect(
        staffResult.bookings.map((booking) => booking.bookingId),
      ).not.toContain(cinemaBBooking.bookingId);

      const booking = staffResult.bookings.find(
        (item) => item.bookingId === cinemaABooking.bookingId,
      );
      expect(booking).not.toHaveProperty('customerEmailMasked');
      expect(booking).not.toHaveProperty('customerEmail');
      expect(booking).not.toHaveProperty('customerPhone');
      expect(booking?.checkInStatus).toBe('not_checked_in');

      const filteredResult = await audienceService.getStaffBookings(
        { query: booking?.bookingCode, status: 'confirmed' },
        staffA,
      );
      expect(filteredResult.bookings.map((item) => item.bookingId)).toEqual([
        cinemaABooking.bookingId,
      ]);

      await expect(
        audienceService.getStaffBookings({ cinemaId: cinemaBId }, staffA),
      ).rejects.toMatchObject({ status: 403 });

      const adminResult = await audienceService.getStaffBookings({}, admin);
      expect(adminResult.cinemas.map((cinema) => cinema.cinemaId)).toEqual(
        expect.arrayContaining([cinemaAId, cinemaBId]),
      );
      expect(adminResult.bookings.map((item) => item.bookingId)).toContain(
        cinemaBBooking.bookingId,
      );
    });

    it('validates without mutating, allows exactly one concurrent check-in, and rejects replay/voided/unpaid/wrong-showtime', async () => {
      const valid = await seedTicket({ showtimeId: showtimeAId });
      const voided = await seedTicket({
        showtimeId: showtimeAId,
        bookingStatus: 'confirmed',
        ticketStatus: 'voided',
      });
      const unpaid = await seedTicket({
        showtimeId: showtimeAId,
        bookingStatus: 'pending_payment',
        ticketStatus: 'valid',
      });
      const otherShowtimeSameCinema = await seedTicket({
        showtimeId: showtimeA2Id,
      });
      const otherCinemaTicket = await seedTicket({ showtimeId: showtimeBId });

      // Validation does NOT mutate status
      const preview = await checkInService.validateTicket(
        showtimeAId,
        valid.ticketCode,
        staffA,
      );
      expect(preview.valid).toBe(true);
      const stillValid = await db('tickets')
        .where({ ticket_code: valid.ticketCode })
        .first();
      expect(stillValid.status).toBe('valid');

      // Concurrent check-in: exactly 1 succeeds, 1 fails with ALREADY_USED
      const results = await Promise.allSettled([
        checkInService.confirmCheckIn(showtimeAId, valid.ticketCode, staffA),
        checkInService.confirmCheckIn(showtimeAId, valid.ticketCode, staffA),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.find((r) => r.status === 'rejected');
      expect(rejected?.status).toBe('rejected');

      // Re-validate shows ALREADY_USED
      expect(
        (
          await checkInService.validateTicket(
            showtimeAId,
            valid.ticketCode,
            staffA,
          )
        ).reasonCode,
      ).toBe('ALREADY_USED');

      // Distinct rejections
      expect(
        (
          await checkInService.validateTicket(
            showtimeAId,
            voided.ticketCode,
            staffA,
          )
        ).reasonCode,
      ).toBe('TICKET_VOIDED');
      expect(
        (
          await checkInService.validateTicket(
            showtimeAId,
            unpaid.ticketCode,
            staffA,
          )
        ).reasonCode,
      ).toBe('PAYMENT_NOT_CONFIRMED');
      const sameCinemaResult = await checkInService.validateTicket(
        showtimeAId,
        otherShowtimeSameCinema.ticketCode,
        staffA,
      );
      expect(sameCinemaResult.valid).toBe(false);
      expect(sameCinemaResult.reasonCode).toBe('WRONG_SHOWTIME');
      expect(sameCinemaResult.ticket).not.toBeNull();

      const otherCinemaResult = await checkInService.validateTicket(
        showtimeAId,
        otherCinemaTicket.ticketCode,
        staffA,
      );
      expect(otherCinemaResult).toEqual({
        valid: false,
        reasonCode: 'WRONG_CINEMA',
        ticket: null,
      });
    });

    it('allows staff audience and check-in after a showtime starts when layout lookup misses', async () => {
      const { ticketCode } = await seedTicket({
        showtimeId: startedShowtimeId,
      });
      const staffB = {
        userId: randomUUID(),
        role: 'staff' as const,
        cinemaIds: [cinemaBId],
      };

      const rows = await audienceService.getAudience(startedShowtimeId, staffA);
      expect(rows.some((row) => row.ticketCode === ticketCode)).toBe(true);

      const preview = await checkInService.validateTicket(
        startedShowtimeId,
        ticketCode,
        staffA,
      );
      expect(preview).toMatchObject({ valid: true, reasonCode: null });

      const checkedIn = await checkInService.confirmCheckIn(
        startedShowtimeId,
        ticketCode,
        staffA,
      );
      expect(checkedIn.checkInStatus).toBe('checked_in');

      await expect(
        audienceService.getAudience(startedShowtimeId, staffB),
      ).rejects.toMatchObject({ status: 403 });
    });
  },
);
