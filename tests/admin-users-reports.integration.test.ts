import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminUsersListResponseSchema,
  reportsSummaryResponseSchema,
  reportFiltersResponseSchema,
} from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';
import { signAccessToken } from '../services/core/src/modules/auth/jwt';

const pgUrl = process.env.CORE_TEST_DATABASE_URL?.trim();
const requirePg = process.env.REQUIRE_PG_TESTS === '1';

describe.skipIf(!pgUrl && !requirePg)(
  'Admin Users & Cinema Reports (PostgreSQL, T043)',
  () => {
    const db = knex({ client: 'pg', connection: pgUrl });
    const app = createApp({ database: db });
    const adminId = randomUUID();
    const managerId = randomUUID();
    const targetUserId = randomUUID();
    const cinemaA = randomUUID();
    const cinemaB = randomUUID();
    const roomA = randomUUID();
    const movieId = randomUUID();
    const showtimeId = randomUUID();
    const holdId = randomUUID();
    const bookingId = randomUUID();

    beforeAll(async () => {
      if (!pgUrl) throw new Error('CORE_TEST_DATABASE_URL required');
      await db.migrate.latest({ directory: 'services/core/migrations' });
      await db('roles')
        .insert([
          { code: 'customer', name: 'Khách hàng', description: 'Customer' },
          { code: 'staff', name: 'Nhân viên', description: 'Staff' },
          { code: 'manager', name: 'Quản lý', description: 'Manager' },
          { code: 'admin', name: 'Quản trị', description: 'Admin' },
        ])
        .onConflict('code')
        .ignore();

      const pw = await bcrypt.hash('SkyCinema@2026', 10);
      await db('cinemas').insert([
        {
          id: cinemaA,
          code: `RPT-A-${cinemaA.slice(0, 6).toUpperCase()}`,
          name: 'Rạp Báo Cáo A',
          address: 'Địa chỉ A',
          is_active: true,
        },
        {
          id: cinemaB,
          code: `RPT-B-${cinemaB.slice(0, 6).toUpperCase()}`,
          name: 'Rạp Báo Cáo B',
          address: 'Địa chỉ B',
          is_active: true,
        },
      ]);
      await db('rooms').insert({
        id: roomA,
        cinema_id: cinemaA,
        code: 'RM-01',
        name: 'Phòng 1',
        is_active: true,
      });
      await db('seats').insert([
        {
          id: randomUUID(),
          room_id: roomA,
          row_label: 'A',
          column_number: 1,
          code: 'A1',
          seat_type: 'standard',
        },
        {
          id: randomUUID(),
          room_id: roomA,
          row_label: 'A',
          column_number: 2,
          code: 'A2',
          seat_type: 'standard',
        },
      ]);
      await db('movies').insert({
        id: movieId,
        title: 'Phim Báo Cáo',
        duration_minutes: 100,
        age_rating: 'P',
        release_date: '2026-12-01',
        status: 'active',
      });
      const startsAt = new Date('2026-12-20T12:00:00.000Z');
      const endsAt = new Date('2026-12-20T13:50:00.000Z');
      await db('showtimes').insert({
        id: showtimeId,
        room_id: roomA,
        movie_id: movieId,
        starts_at: startsAt,
        ends_at: endsAt,
        format: '2D',
        status: 'on_sale',
      });
      await db('users').insert([
        {
          id: adminId,
          email: `admin-${adminId}@sky.test`,
          password_hash: pw,
          full_name: 'Admin Report',
          role: 'admin',
          status: 'active',
        },
        {
          id: managerId,
          email: `mgr-${managerId}@sky.test`,
          password_hash: pw,
          full_name: 'Manager Report',
          role: 'manager',
          status: 'active',
        },
        {
          id: targetUserId,
          email: `usr-${targetUserId}@sky.test`,
          password_hash: pw,
          full_name: 'Target User',
          role: 'customer',
          status: 'active',
        },
      ]);
      await db('user_cinema_assignments').insert({
        user_id: managerId,
        cinema_id: cinemaA,
      });
      await db('seat_holds').insert({
        id: holdId,
        showtime_id: showtimeId,
        holder_type: 'user',
        user_id: targetUserId,
        status: 'converted',
        created_at: new Date('2026-12-20T10:00:00.000Z'),
        expires_at: new Date('2026-12-20T10:05:00.000Z'),
      });
      await db('bookings').insert({
        id: bookingId,
        booking_code: `SKC-RPT-${bookingId.slice(0, 6).toUpperCase()}`,
        seat_hold_id: holdId,
        showtime_id: showtimeId,
        user_id: targetUserId,
        customer_name: 'Khách',
        customer_email: 'khach@sky.test',
        customer_phone: '0901234567',
        seats_subtotal_vnd: 150_000,
        combos_subtotal_vnd: 79_000,
        total_vnd: 229_000,
        status: 'confirmed',
        hold_expires_at: new Date('2026-12-20T10:05:00.000Z'),
        confirmed_at: new Date('2026-12-20T10:02:00.000Z'),
      });
      await db('booking_seats').insert({
        id: randomUUID(),
        booking_id: bookingId,
        showtime_id: showtimeId,
        seat_id: randomUUID(),
        seat_code: 'A1',
        seat_type: 'standard',
        seat_count: 2,
        unit_price_vnd: 75_000,
        is_active: true,
      });
    });

    afterAll(async () => {
      await db('booking_seats').where({ booking_id: bookingId }).del();
      await db('bookings').where({ id: bookingId }).del();
      await db('seat_holds').where({ id: holdId }).del();
      await db('showtimes').where({ id: showtimeId }).del();
      await db('movies').where({ id: movieId }).del();
      await db('user_cinema_assignments')
        .whereIn('user_id', [adminId, managerId, targetUserId])
        .del();
      await db('users').whereIn('id', [adminId, managerId, targetUserId]).del();
      await db('seats').where({ room_id: roomA }).del();
      await db('rooms').where({ id: roomA }).del();
      await db('cinemas').whereIn('id', [cinemaA, cinemaB]).del();
      await db.destroy();
    });

    it('manages users, rejects non-existent cinema FK, and locks accounts immediately', async () => {
      const adminToken = (
        await signAccessToken({ userId: adminId, role: 'admin', cinemaIds: [] })
      ).accessToken;

      const listRes = await request(app)
        .get('/api/v1/admin/users?search=Target')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      expect(
        adminUsersListResponseSchema.parse(listRes.body).data.length,
      ).toBeGreaterThanOrEqual(1);

      const badFk = await request(app)
        .patch(`/api/v1/admin/users/${targetUserId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'staff', cinemaIds: [randomUUID()] });
      expect(badFk.status).toBe(400);

      const okRole = await request(app)
        .patch(`/api/v1/admin/users/${targetUserId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'staff', cinemaIds: [cinemaA] });
      expect(okRole.status).toBe(200);
      expect(okRole.body.data.cinemaIds).toEqual([cinemaA]);

      const lockRes = await request(app)
        .patch(`/api/v1/admin/users/${targetUserId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'locked', lockedReason: 'policy' });
      expect(lockRes.status).toBe(200);
      expect(lockRes.body.data.status).toBe('locked');
    });

    it('computes integer VND reports, scopes managers to assigned cinemas, and exports UTF-8 BOM CSV', async () => {
      const adminToken = (
        await signAccessToken({ userId: adminId, role: 'admin', cinemaIds: [] })
      ).accessToken;
      const mgrToken = (
        await signAccessToken({
          userId: managerId,
          role: 'manager',
          cinemaIds: [cinemaA],
        })
      ).accessToken;

      const mgrDenied = await request(app)
        .get(
          `/api/v1/admin/reports/summary?from=2026-12-20&to=2026-12-20&cinemaId=${cinemaB}`,
        )
        .set('Authorization', `Bearer ${mgrToken}`);
      expect(mgrDenied.status).toBe(403);

      const mgrOk = await request(app)
        .get(
          `/api/v1/admin/reports/summary?from=2026-12-20&to=2026-12-20&cinemaId=${cinemaA}`,
        )
        .set('Authorization', `Bearer ${mgrToken}`);
      expect(mgrOk.status).toBe(200);
      const parsed = reportsSummaryResponseSchema.parse(mgrOk.body);
      expect(parsed.data.kpis.revenueVnd).toBe(229_000);
      expect(parsed.data.kpis.comboRevenueVnd).toBe(79_000);
      expect(parsed.data.kpis.ticketsSold).toBe(2);
      expect(parsed.data.kpis.comboAttachRatePct).toBe(100);

      const csvRes = await request(app)
        .get(
          `/api/v1/admin/reports/export.csv?from=2026-12-20&to=2026-12-20&cinemaId=${cinemaA}`,
        )
        .set('Authorization', `Bearer ${adminToken}`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text.startsWith('\uFEFF')).toBe(true);
      expect(csvRes.text).toContain('229000');
    });

    it('calculates occupancy by local screening day, including advance sales and empty shows', async () => {
      const token = (
        await signAccessToken({
          userId: managerId,
          role: 'manager',
          cinemaIds: [cinemaA],
        })
      ).accessToken;
      const get = (path: string) =>
        request(app)
          .get('/api/v1/admin/reports/' + path)
          .set('Authorization', 'Bearer ' + token);
      const summary = async (day: string, film = movieId) => {
        const r = await get('summary')
          .query({ from: day, to: day, cinemaId: cinemaA, movieId: film })
          .expect(200);
        return reportsSummaryResponseSchema.parse(r.body).data;
      };
      const emptyId = randomUUID();
      const otherFilm = randomUUID();
      try {
        await db('movies').insert({
          id: otherFilm,
          title: 'Phim chưa bán vé',
          duration_minutes: 90,
          age_rating: 'P',
          release_date: '2026-12-01',
          status: 'active',
        });
        await db('showtimes').insert({
          id: emptyId,
          room_id: roomA,
          movie_id: otherFilm,
          starts_at: '2026-12-20T00:00:00+07:00',
          ends_at: '2026-12-20T01:30:00+07:00',
          format: '2D',
          status: 'on_sale',
        });
        await db('bookings')
          .where({ id: bookingId })
          .update({ confirmed_at: '2026-12-19T23:59:59+07:00' });
        const filters = reportFiltersResponseSchema.parse(
          (await get('filters').expect(200)).body,
        ).data;
        expect(filters.cinemas.map((c) => c.cinemaId)).toEqual([cinemaA]);
        expect(filters.movies.map((m) => m.movieId).sort()).toEqual(
          [movieId, otherFilm].sort(),
        );
        const sale = await summary('2026-12-19');
        expect(sale.kpis).toMatchObject({
          ticketsSold: 2,
          revenueVnd: 229000,
          totalCapacity: 0,
          occupiedSeats: 0,
          occupancyRatePct: 0,
        });
        expect(sale.topMovies.map((m) => m.movieId)).toEqual([movieId]);
        const screening = await summary('2026-12-20');
        expect(screening.kpis).toMatchObject({
          ticketsSold: 0,
          revenueVnd: 0,
          totalCapacity: 2,
          occupiedSeats: 2,
          occupancyRatePct: 100,
        });
        const empty = await summary('2026-12-20', otherFilm);
        expect(empty.kpis).toMatchObject({
          totalCapacity: 2,
          occupiedSeats: 0,
          occupancyRatePct: 0,
        });
        expect((await summary('2026-12-19', otherFilm)).series).toEqual([]);
        const all = await get('summary')
          .query({ from: '2026-12-20', to: '2026-12-20' })
          .expect(200);
        expect(all.body.data.kpis).toMatchObject({
          totalCapacity: 4,
          occupiedSeats: 2,
          occupancyRatePct: 50,
        });
        const query = {
          from: '2026-12-19',
          to: '2026-12-20',
          cinemaId: cinemaA,
          movieId,
        };
        expect(
          (await get('export.csv').query(query).expect(200)).text,
        ).toContain('229000');
        expect(
          (
            await get('export.csv')
              .query({ ...query, movieId: otherFilm })
              .expect(200)
          ).text
            .trim()
            .split('\n'),
        ).toHaveLength(1);
        await get('export.csv')
          .query({ ...query, cinemaId: cinemaB })
          .expect(403);
        await get('summary')
          .query({ ...query, cinemaId: cinemaB })
          .expect(403);
      } finally {
        await db('bookings')
          .where({ id: bookingId })
          .update({ confirmed_at: '2026-12-20T10:02:00Z' });
        await db('showtimes').where({ id: emptyId }).del();
        await db('movies').where({ id: otherFilm }).del();
      }
    });

    it('revokes report and CSV access immediately for stale manager JWTs', async () => {
      const mgrToken = (
        await signAccessToken({
          userId: managerId,
          role: 'manager',
          cinemaIds: [cinemaA],
        })
      ).accessToken;
      const query = `from=2026-12-20&to=2026-12-20&cinemaId=${cinemaA}`;
      const noScope = 'from=2026-12-20&to=2026-12-20';
      const get = (path: string) =>
        request(app).get(path).set('Authorization', `Bearer ${mgrToken}`);

      // Removed from cinema A: explicit scope is 403, implicit scope leaks nothing.
      await db('user_cinema_assignments').where({ user_id: managerId }).del();
      expect((await get(`/api/v1/admin/reports/summary?${query}`)).status).toBe(
        403,
      );
      expect(
        (await get(`/api/v1/admin/reports/export.csv?${query}`)).status,
      ).toBe(403);
      const implicit = await get(`/api/v1/admin/reports/summary?${noScope}`);
      expect(implicit.status).toBe(200);
      expect(implicit.body.data.kpis.revenueVnd).toBe(0);
      const implicitCsv = await get(
        `/api/v1/admin/reports/export.csv?${noScope}`,
      );
      expect(implicitCsv.text).not.toContain('229000');

      await db('user_cinema_assignments').insert({
        user_id: managerId,
        cinema_id: cinemaA,
      });

      // Locked account and changed role: both endpoints are 403.
      for (const patch of [{ status: 'locked' }, { role: 'staff' }]) {
        await db('users').where({ id: managerId }).update(patch);
        expect(
          (await get(`/api/v1/admin/reports/summary?${query}`)).status,
        ).toBe(403);
        expect(
          (await get(`/api/v1/admin/reports/export.csv?${query}`)).status,
        ).toBe(403);
        await db('users')
          .where({ id: managerId })
          .update({ status: 'active', role: 'manager' });
      }
    });
  },
);
