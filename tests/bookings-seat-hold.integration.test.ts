import { randomUUID } from 'node:crypto';
import { reapExpiredHoldsAndBookings } from '../services/core/src/modules/bookings/hold-reaper-worker';
import {
  SeatEventBus,
  type SeatDeltaEvent,
} from '../services/core/src/modules/bookings/seat-stream';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import type { Knex } from 'knex';
import {
  createSeatHoldResponseSchema,
  errorSchema,
  releaseSeatHoldResponseSchema,
  seatHoldDetailResponseSchema,
  showtimeSeatsResponseSchema,
  type ShowtimeLayout,
} from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';
import type {
  AuthRepository,
  UserRecord,
} from '../services/core/src/modules/auth';
import { signAccessToken } from '../services/core/src/modules/auth/jwt';
import { PgBookingsRepository } from '../services/core/src/modules/bookings/bookings.repository';
import {
  CinemasApiSeatLayoutProvider,
  SeededSeatLayoutProvider,
} from '../services/core/src/modules/bookings/seat-layout-provider';
import {
  InMemoryBookingsRepository,
  createPgTestDb,
  expireHoldForTestInPg,
} from './helpers/core-db-test-helper';

function extractGuestCookie(res: request.Response): string {
  const setCookie = res.headers['set-cookie'];
  if (!Array.isArray(setCookie) || setCookie.length === 0) {
    throw new Error('Missing Set-Cookie header');
  }
  return setCookie[0].split(';')[0];
}

describe('Bookings Seat Hold API & Concurrency/Expiration (In-Memory Repository)', () => {
  let repo: InMemoryBookingsRepository;
  let users: Map<string, UserRecord>;
  let authRepository: AuthRepository;
  let app: ReturnType<typeof createApp>;

  function registerTestUser(
    id: string,
    role: UserRecord['role'] = 'customer',
    overrides: Partial<UserRecord> = {},
  ) {
    const now = new Date();
    users.set(id, {
      id,
      email: `${id}@sky.test`,
      passwordHash: null,
      fullName: 'Test User',
      phone: null,
      role,
      status: 'active',
      cinemaIds: [],
      emailVerifiedAt: now,
      lockedAt: null,
      lockedReason: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });
  }

  beforeEach(() => {
    repo = new InMemoryBookingsRepository({
      soldSeats: [
        { showtimeId: 'demo-showtime-01', seatId: 'seat-E3', seatCode: 'E3' },
        { showtimeId: 'demo-showtime-01', seatId: 'seat-B3', seatCode: 'B3' },
      ],
    });
    users = new Map<string, UserRecord>();
    authRepository = {
      async findById(id: string) {
        const user = users.get(id);
        return user ? { ...user, cinemaIds: [...user.cinemaIds] } : null;
      },
    } as unknown as AuthRepository;
    app = createApp({
      authRepository,
      bookingsRepository: repo,
      seatLayoutProvider: new SeededSeatLayoutProvider(),
    });
  });

  it('rejects mismatched admission counts without holding a seat', async () => {
    const map = await request(app).get(
      '/api/v1/showtimes/demo-showtime-01/seats',
    );
    const cookie = extractGuestCookie(map);
    const seat = showtimeSeatsResponseSchema
      .parse(map.body)
      .data.seats.find(
        (item) => item.status === 'available' && item.type === 'standard',
      )!;
    const rejected = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .set('Cookie', cookie)
      .send({ seatIds: [seat.id], expectedTicketCount: 2 });
    expect(rejected.status).toBe(400);
    expect(errorSchema.parse(rejected.body).error).toMatchObject({
      code: 'SEAT_COUNT_MISMATCH',
      details: { expectedTicketCount: 2, actualTicketCount: 1 },
    });
    const accepted = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .set('Cookie', cookie)
      .send({ seatIds: [seat.id], expectedTicketCount: 1 });
    expect(accepted.status).toBe(201);
  });

  it('T015: reads showtime seat map with 3 seat types, issues HttpOnly SameSite=Strict cookie, and handles 404', async () => {
    const res = await request(app).get(
      '/api/v1/showtimes/demo-showtime-01/seats',
    );
    expect(res.status).toBe(200);
    const parsed = showtimeSeatsResponseSchema.parse(res.body);
    expect(parsed.data.layoutSource).toBe('seeded_fallback');
    expect(parsed.data.seats.some((s) => s.type === 'standard')).toBe(true);
    expect(parsed.data.seats.some((s) => s.type === 'vip')).toBe(true);
    expect(parsed.data.seats.some((s) => s.type === 'couple')).toBe(true);
    expect(parsed.data.seats.find((s) => s.id === 'seat-E3')?.status).toBe(
      'sold',
    );

    const cookies = res.headers['set-cookie'];
    expect(Array.isArray(cookies)).toBe(true);
    expect(cookies[0]).toContain('sky_guest_session=');
    expect(cookies[0]).toContain('HttpOnly');
    expect(cookies[0]).toContain('SameSite=Strict');

    const notFound = await request(app).get(
      '/api/v1/showtimes/unknown-id/seats',
    );
    expect(notFound.status).toBe(404);
    expect(errorSchema.parse(notFound.body).error.code).toBe(
      'SHOWTIME_NOT_FOUND',
    );
  });

  it('T015: supports CinemasApiSeatLayoutProvider when Cinemas API is available and surfaces 503 on failure', async () => {
    const customLayout: ShowtimeLayout = {
      showtimeId: 'viet-showtime-99',
      movieId: 'movie-99',
      movieTitle: 'Phim từ API Việt',
      ageRating: 'P',
      formatLabel: '2D',
      durationMinutes: 95,
      cinemaId: 'cinema-viet',
      cinemaName: 'Rạp Việt',
      roomName: 'Phòng VIP 01',
      startsAtIso: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
      rows: ['A'],
      seats: [
        {
          id: 'v-A1',
          code: 'A1',
          row: 'A',
          col: 1,
          type: 'standard',
          priceVnd: 80_000,
          seatCount: 1,
        },
        {
          id: 'v-H1',
          code: 'H1-L',
          row: 'H',
          col: 1,
          type: 'couple',
          priceVnd: 100_000,
          seatCount: 1,
          pairId: 'pair-v-H1',
        },
        {
          id: 'v-H2',
          code: 'H1-R',
          row: 'H',
          col: 2,
          type: 'couple',
          priceVnd: 100_000,
          seatCount: 1,
          pairId: 'pair-v-H1',
        },
      ],
    };

    const okProvider = new CinemasApiSeatLayoutProvider(
      'http://cinemas.internal',
      async () =>
        new Response(JSON.stringify({ data: customLayout }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const vietApp = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: okProvider,
    });

    const okRes = await request(vietApp).get(
      '/api/v1/showtimes/viet-showtime-99/seats',
    );
    expect(okRes.status).toBe(200);
    expect(
      showtimeSeatsResponseSchema.parse(okRes.body).data.layoutSource,
    ).toBe('cinemas_api');

    // Reject half of a couple seat pair from Việt's layout
    const incompleteRes = await request(vietApp)
      .post('/api/v1/showtimes/viet-showtime-99/holds')
      .send({ seatIds: ['v-H1'] });
    expect(incompleteRes.status).toBe(400);
    expect(errorSchema.parse(incompleteRes.body).error.code).toBe(
      'COUPLE_SEAT_INCOMPLETE',
    );

    const downProvider = new CinemasApiSeatLayoutProvider(
      'http://cinemas.internal',
      async () => {
        throw new Error('ECONNREFUSED');
      },
    );
    const downApp = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: downProvider,
    });
    const downRes = await request(downApp).get(
      '/api/v1/showtimes/viet-showtime-99/seats',
    );
    expect(downRes.status).toBe(503);
    expect(errorSchema.parse(downRes.body).error.code).toBe(
      'UPSTREAM_CINEMAS_UNAVAILABLE',
    );
  });

  it('T015: enforces server-authoritative expiration (including 15m cutoff truncation), 8-seat limit, F5 reload, and release ownership', async () => {
    // Hold seats ignoring client-forged price/expiresAtIso
    const holdRes = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .send({
        seatIds: ['seat-E5', 'seat-H3-H4'],
        expiresAtIso: '2099-01-01T00:00:00.000Z',
        subtotalVnd: 1,
      });
    expect(holdRes.status).toBe(201);
    const cookieA = extractGuestCookie(holdRes);
    const holdData = createSeatHoldResponseSchema.parse(holdRes.body).data;
    expect(holdData.subtotalVnd).toBe(95_000 + 210_000);

    const serverNowMs = Date.parse(holdData.serverNowIso);
    const expiresMs = Date.parse(holdData.expiresAtIso);
    expect(expiresMs - serverNowMs).toBe(5 * 60_000);

    // F5 reload with same guest cookie restores held_by_me & activeHold
    const reloadRes = await request(app)
      .get('/api/v1/showtimes/demo-showtime-01/seats')
      .set('Cookie', cookieA);
    expect(reloadRes.status).toBe(200);
    const reloadData = showtimeSeatsResponseSchema.parse(reloadRes.body).data;
    expect(reloadData.activeHold?.holdId).toBe(holdData.holdId);
    expect(reloadData.seats.find((s) => s.id === 'seat-E5')?.status).toBe(
      'held_by_me',
    );

    // Another visitor sees held_by_other and cannot release
    const otherView = await request(app).get(
      '/api/v1/showtimes/demo-showtime-01/seats',
    );
    const cookieB = extractGuestCookie(otherView);
    expect(
      showtimeSeatsResponseSchema
        .parse(otherView.body)
        .data.seats.find((s) => s.id === 'seat-E5')?.status,
    ).toBe('held_by_other');

    const forbiddenRelease = await request(app)
      .delete(`/api/v1/holds/${holdData.holdId}`)
      .set('Cookie', cookieB);
    expect(forbiddenRelease.status).toBe(403);
    expect(errorSchema.parse(forbiddenRelease.body).error.code).toBe(
      'HOLD_FORBIDDEN',
    );

    // Owner releases -> 200, and second call is idempotent 200
    const release1 = await request(app)
      .delete(`/api/v1/holds/${holdData.holdId}`)
      .set('Cookie', cookieA);
    expect(release1.status).toBe(200);
    expect(releaseSeatHoldResponseSchema.parse(release1.body).data.status).toBe(
      'released',
    );

    const release2 = await request(app)
      .delete(`/api/v1/holds/${holdData.holdId}`)
      .set('Cookie', cookieA);
    expect(release2.status).toBe(200);

    // Converted hold returns 409 HOLD_ALREADY_CLOSED
    const holdRes2 = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .set('Cookie', cookieA)
      .send({ seatIds: ['seat-A1'] });
    const hold2Id = createSeatHoldResponseSchema.parse(holdRes2.body).data
      .holdId;
    repo.markHoldConvertedForTest(hold2Id);
    const convertedDelete = await request(app)
      .delete(`/api/v1/holds/${hold2Id}`)
      .set('Cookie', cookieA);
    expect(convertedDelete.status).toBe(409);
    expect(errorSchema.parse(convertedDelete.body).error.code).toBe(
      'HOLD_ALREADY_CLOSED',
    );

    // Closed showtime (<= 15m before start) rejects hold
    const closedRes = await request(app)
      .post('/api/v1/showtimes/demo-showtime-closed/holds')
      .send({ seatIds: ['seat-A1'] });
    expect(closedRes.status).toBe(409);
    expect(errorSchema.parse(closedRes.body).error.code).toBe(
      'ONLINE_SALES_CLOSED',
    );

    // Near-cutoff showtime (17m before start) truncates hold expiration to 2m
    const nearCutoffLayout: ShowtimeLayout = {
      ...(await new SeededSeatLayoutProvider().getShowtimeLayout(
        'demo-showtime-01',
      ))!.layout,
      showtimeId: 'near-cutoff-st',
      startsAtIso: new Date(Date.now() + 17 * 60_000).toISOString(),
    };
    const nearApp = createApp({
      bookingsRepository: repo,
      seatLayoutProvider: new SeededSeatLayoutProvider([nearCutoffLayout]),
    });
    const nearRes = await request(nearApp)
      .post('/api/v1/showtimes/near-cutoff-st/holds')
      .send({ seatIds: ['seat-A1'] });
    expect(nearRes.status).toBe(201);
    const nearData = createSeatHoldResponseSchema.parse(nearRes.body).data;
    const truncatedMs =
      Date.parse(nearData.expiresAtIso) - Date.parse(nearData.serverNowIso);
    expect(truncatedMs).toBeGreaterThan(60_000);
    expect(truncatedMs).toBeLessThanOrEqual(2 * 60_000 + 5000);

    // 8-seat-unit limit: 7 singles + 1 couple (9 units) rejected
    const tooManyRes = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .send({
        seatIds: [
          'seat-A1',
          'seat-A2',
          'seat-A3',
          'seat-A4',
          'seat-A5',
          'seat-A6',
          'seat-A7',
          'seat-H1-H2',
        ],
      });
    expect(tooManyRes.status).toBe(400);
    expect(errorSchema.parse(tooManyRes.body).error.code).toBe(
      'SEAT_LIMIT_EXCEEDED',
    );

    // Missing hold returns 404
    const missingHold = await request(app).delete(
      `/api/v1/holds/${randomUUID()}`,
    );
    expect(missingHold.status).toBe(404);
  });

  it('T018: allows only one winner when two concurrent requests compete for the same seat or overlapping seats', async () => {
    const agentA = await request(app).get(
      '/api/v1/showtimes/demo-showtime-01/seats',
    );
    const agentB = await request(app).get(
      '/api/v1/showtimes/demo-showtime-01/seats',
    );
    const cookieA = extractGuestCookie(agentA);
    const cookieB = extractGuestCookie(agentB);

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/showtimes/demo-showtime-01/holds')
        .set('Cookie', cookieA)
        .send({ seatIds: ['seat-E5', 'seat-E6'] }),
      request(app)
        .post('/api/v1/showtimes/demo-showtime-01/holds')
        .set('Cookie', cookieB)
        .send({ seatIds: ['seat-E6', 'seat-E7'] }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const loser = r1.status === 409 ? r1 : r2;
    const loserErr = errorSchema.parse(loser.body).error;
    expect(loserErr.code).toBe('SEAT_CONFLICT');
    expect(
      (loserErr.details as { conflictSeatCodes: string[] }).conflictSeatCodes,
    ).toContain('E6');

    expect(repo.countActiveItems('demo-showtime-01', 'seat-E6')).toBe(1);
    // All-or-nothing: non-overlapping seat of the losing request was NOT held
    const winner = r1.status === 201 ? r1 : r2;
    const winnerSeats = createSeatHoldResponseSchema.parse(winner.body).data
      .seatIds;
    const loserOnlySeat = winnerSeats.includes('seat-E5')
      ? 'seat-E7'
      : 'seat-E5';
    expect(repo.countActiveItems('demo-showtime-01', loserOnlySeat)).toBe(0);
  });

  it('T019: releases expired hold seats immediately (0s lag) for both GET and a second actor POST', async () => {
    const holdA = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .send({ seatIds: ['seat-E5'] });
    expect(holdA.status).toBe(201);
    const holdAId = createSeatHoldResponseSchema.parse(holdA.body).data.holdId;

    repo.expireHoldForTest(holdAId);

    const readAfterExpiry = await request(app).get(
      '/api/v1/showtimes/demo-showtime-01/seats',
    );
    expect(readAfterExpiry.status).toBe(200);
    const seatE5 = showtimeSeatsResponseSchema
      .parse(readAfterExpiry.body)
      .data.seats.find((s) => s.id === 'seat-E5');
    expect(seatE5?.status).toBe('available');

    const cookieB = extractGuestCookie(readAfterExpiry);
    const holdB = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .set('Cookie', cookieB)
      .send({ seatIds: ['seat-E5'] });
    expect(holdB.status).toBe(201);
  });

  it('T020: atomically replaces same-holder hold on valid change and preserves old hold when new selection conflicts (409)', async () => {
    const holdA1 = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .send({ seatIds: ['seat-A1'] });
    expect(holdA1.status).toBe(201);
    const cookieA = extractGuestCookie(holdA1);

    // Valid replacement -> seat-A1 released, seat-A2 held
    const holdA2 = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .set('Cookie', cookieA)
      .send({ seatIds: ['seat-A2'] });
    expect(holdA2.status).toBe(201);
    expect(repo.countActiveItems('demo-showtime-01', 'seat-A1')).toBe(0);
    expect(repo.countActiveItems('demo-showtime-01', 'seat-A2')).toBe(1);

    // Actor B holds seat-E5
    const holdB = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .send({ seatIds: ['seat-E5'] });
    expect(holdB.status).toBe(201);

    // Actor A tries to switch to seat-E5 -> fails 409 AND keeps seat-A2 intact
    const failedSwitch = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .set('Cookie', cookieA)
      .send({ seatIds: ['seat-E5'] });
    expect(failedSwitch.status).toBe(409);
    expect(repo.countActiveItems('demo-showtime-01', 'seat-A2')).toBe(1);
  });

  it('T028: responds under 100ms for GET seat map and includes required security/observability headers', async () => {
    // Warm up
    await request(app).get('/api/v1/showtimes/demo-showtime-01/seats');

    const start = performance.now();
    const res = await request(app).get(
      '/api/v1/showtimes/demo-showtime-01/seats',
    );
    const elapsedMs = performance.now() - start;

    expect(res.status).toBe(200);
    expect(elapsedMs).toBeLessThan(100);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('US1: supports authenticated customer hold, GET /api/v1/holds/:holdId, ownership check, and release', async () => {
    const customerId = randomUUID();
    const otherId = randomUUID();
    registerTestUser(customerId, 'customer');
    registerTestUser(otherId, 'customer');
    const { accessToken: customerToken } = await signAccessToken({
      userId: customerId,
      role: 'customer',
      cinemaIds: [],
    });
    const { accessToken: otherToken } = await signAccessToken({
      userId: otherId,
      role: 'customer',
      cinemaIds: [],
    });

    const holdRes = await request(app)
      .post('/api/v1/showtimes/demo-showtime-01/holds')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ seatIds: ['seat-A1', 'seat-A2'] });
    expect(holdRes.status).toBe(201);
    const holdId = createSeatHoldResponseSchema.parse(holdRes.body).data.holdId;

    const mapAsOwner = await request(app)
      .get('/api/v1/showtimes/demo-showtime-01/seats')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(mapAsOwner.status).toBe(200);
    const parsedMap = showtimeSeatsResponseSchema.parse(mapAsOwner.body);
    expect(parsedMap.data.activeHold?.holdId).toBe(holdId);
    expect(parsedMap.data.seats.find((s) => s.id === 'seat-A1')?.status).toBe(
      'held_by_me',
    );

    const holdDetail = await request(app)
      .get(`/api/v1/holds/${holdId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(holdDetail.status).toBe(200);
    const parsedDetail = seatHoldDetailResponseSchema.parse(holdDetail.body);
    expect(parsedDetail.data.seatsSubtotalVnd).toBe(150_000);

    const forbiddenDetail = await request(app)
      .get(`/api/v1/holds/${holdId}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(forbiddenDetail.status).toBe(403);

    const releaseRes = await request(app)
      .delete(`/api/v1/holds/${holdId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(releaseRes.status).toBe(200);

    const afterRelease = await request(app)
      .get(`/api/v1/holds/${holdId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(afterRelease.status).toBe(409);
    expect(errorSchema.parse(afterRelease.body).error.code).toBe(
      'HOLD_EXPIRED',
    );
  });
});

describe('PgBookingsRepository post-lock wall-clock checks', () => {
  it('acquires advisory locks before reading clock_timestamp() and rejects when post-lock time crosses online sales cutoff', async () => {
    const events: string[] = [];
    const postLockNow = new Date('2026-12-20T19:15:00.000Z');
    const startsAt = new Date('2026-12-20T19:30:00.000Z'); // cutoff = 19:15:00Z -> expired after lock

    const mockTrx = {
      raw: async (sql: string) => {
        if (sql.includes('pg_advisory_xact_lock')) {
          events.push('lock');
          return { rows: [] };
        }
        if (sql.includes('clock_timestamp()')) {
          events.push('clock_timestamp');
          return { rows: [{ server_now: postLockNow }] };
        }
        throw new Error(`Unexpected SQL: ${sql}`);
      },
    };
    const mockDb = {
      transaction: async <T>(fn: (trx: typeof mockTrx) => Promise<T>) =>
        fn(mockTrx),
    } as unknown as Knex;

    const pgRepo = new PgBookingsRepository(mockDb);
    await expect(
      pgRepo.createOrReplaceHoldAtomic({
        showtimeId: 'st-lock-test',
        startsAt,
        actor: {
          holderType: 'guest',
          userId: null,
          guestSessionHash: 'hash-1',
        },
        seats: [
          {
            id: 'seat-A1',
            code: 'A1',
            row: 'A',
            col: 1,
            type: 'standard',
            priceVnd: 75_000,
            seatCount: 1,
          },
        ],
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'ONLINE_SALES_CLOSED',
    });

    expect(events).toEqual(['lock', 'lock', 'clock_timestamp']);
  });

  it('acquires FOR UPDATE lock before reading clock_timestamp() in releaseHold and marks status as expired when past hold expiry', async () => {
    const events: string[] = [];
    const updates: Array<Record<string, unknown>> = [];
    const holdExpiresAt = new Date('2026-12-20T19:05:00.000Z');
    const postLockNow = new Date('2026-12-20T19:05:00.500Z'); // waited past expiry while waiting for row lock

    const mockTrxFn = Object.assign(
      (table: string) => {
        const builder = {
          where: () => builder,
          andWhere: () => builder,
          forUpdate: () => {
            events.push(`forUpdate:${table}`);
            return builder;
          },
          first: async () => ({
            id: 'hold-1',
            holder_type: 'guest',
            user_id: null,
            guest_session_hash: 'hash-1',
            status: 'active',
            expires_at: holdExpiresAt.toISOString(),
            released_at: null,
          }),
          update: async (payload: Record<string, unknown>) => {
            updates.push(payload);
            return 1;
          },
        };
        return builder;
      },
      {
        raw: async (sql: string) => {
          if (sql.includes('clock_timestamp()')) {
            events.push('clock_timestamp');
            return { rows: [{ server_now: postLockNow }] };
          }
          throw new Error(`Unexpected SQL: ${sql}`);
        },
      },
    );

    const mockDb = {
      transaction: async <T>(fn: (trx: typeof mockTrxFn) => Promise<T>) =>
        fn(mockTrxFn),
    } as unknown as Knex;

    const pgRepo = new PgBookingsRepository(mockDb);
    const res = await pgRepo.releaseHold('hold-1', {
      holderType: 'guest',
      userId: null,
      guestSessionHash: 'hash-1',
    });

    expect(events).toEqual(['forUpdate:seat_holds', 'clock_timestamp']);
    expect(res.status).toBe('expired');
    expect(updates[0]).toMatchObject({ status: 'expired' });
  });

  it('acquires sorted seat advisory locks before hold lock and FOR UPDATE in createBookingFromHold', async () => {
    const events: string[] = [];
    const postLockNow = new Date('2026-12-20T19:05:00.500Z');
    const holdExpiresAt = new Date('2026-12-20T19:05:00.000Z');

    const mockTrxFn = Object.assign(
      (table: string) => {
        let isForUpdate = false;
        const builder = {
          where: () => builder,
          andWhere: () => builder,
          forUpdate: () => {
            isForUpdate = true;
            events.push(`forUpdate:${table}`);
            return builder;
          },
          select: async () => {
            if (table === 'seat_hold_items') {
              return [{ seat_id: 'seat-B2' }, { seat_id: 'seat-A1' }];
            }
            return [];
          },
          first: async () => {
            if (table === 'seat_holds' && !isForUpdate) {
              return { showtime_id: 'st-lock-test' };
            }
            return {
              id: 'hold-1',
              showtime_id: 'st-lock-test',
              holder_type: 'guest',
              user_id: null,
              guest_session_hash: 'hash-1',
              status: 'expired',
              expires_at: holdExpiresAt.toISOString(),
            };
          },
        };
        return builder;
      },
      {
        raw: async (sql: string, bindings?: unknown[]) => {
          if (sql.includes('pg_advisory_xact_lock')) {
            events.push(`lock:${String(bindings?.[0] ?? '')}`);
            return { rows: [] };
          }
          if (sql.includes('clock_timestamp()')) {
            events.push('clock_timestamp');
            return { rows: [{ server_now: postLockNow }] };
          }
          throw new Error(`Unexpected SQL: ${sql}`);
        },
      },
    );

    const mockDb = {
      transaction: async <T>(fn: (trx: typeof mockTrxFn) => Promise<T>) =>
        fn(mockTrxFn),
    } as unknown as Knex;

    const pgRepo = new PgBookingsRepository(mockDb);
    const startsAt = new Date('2026-12-20T19:30:00.000Z');
    await expect(
      pgRepo.createBookingFromHold({
        holdId: 'hold-1',
        startsAt,
        showtimeSnapshot: {
          showtimeId: 'st-lock-test',
          movieId: 'movie-1',
          movieTitle: 'Movie 1',
          ageRating: 'P',
          formatLabel: '2D',
          cinemaId: 'cinema-1',
          cinemaName: 'Cinema 1',
          roomName: 'Room 1',
          startsAtIso: startsAt.toISOString(),
        },
        context: { auth: null, guestSessionHash: 'hash-1' },
        customerName: 'Test User',
        customerEmail: 'test@skycinema.vn',
        customerPhone: '0901234567',
        combos: [],
      }),
    ).rejects.toMatchObject({ status: 409, code: 'HOLD_EXPIRED' });

    expect(events).toEqual([
      'lock:st-lock-test:seat:seat-A1',
      'lock:st-lock-test:seat:seat-B2',
      'lock:hold:hold-1',
      'forUpdate:seat_holds',
      'clock_timestamp',
    ]);
  });
});

// Live PostgreSQL 17 integration suite — strictly requires dedicated CORE_TEST_DATABASE_URL (never falls back to DATABASE_URL)
const pgUrl = process.env.CORE_TEST_DATABASE_URL?.trim();
const requirePgTests =
  process.env.REQUIRE_PG_TESTS === '1' ||
  process.env.REQUIRE_PG_TESTS === 'true' ||
  process.env.CI === 'true';
const hasDedicatedPgUrl = Boolean(pgUrl);
const shouldRunPgSuite = requirePgTests || hasDedicatedPgUrl;

describe.skipIf(!shouldRunPgSuite)(
  'Bookings Seat Hold (Live PostgreSQL 17 Integration)',
  () => {
    const pgTestShowtimeId = `pg-test-showtime-${randomUUID()}`;
    let pgDb: Knex | null = null;
    let pgApp: ReturnType<typeof createApp> | null = null;

    beforeAll(async () => {
      if (!pgUrl) {
        throw new Error(
          'CORE_TEST_DATABASE_URL is required when PostgreSQL integration tests are enabled (DATABASE_URL is intentionally ignored to protect dev databases).',
        );
      }
      pgDb = await createPgTestDb(pgUrl);
      const baseProvided =
        await new SeededSeatLayoutProvider().getShowtimeLayout(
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
      pgApp = createApp({
        bookingsRepository: new PgBookingsRepository(pgDb),
        seatLayoutProvider: new SeededSeatLayoutProvider([isolatedLayout]),
      });
    });

    const cleanupTestHolds = async () => {
      if (!pgDb) return;
      await pgDb('bookings').where('showtime_id', pgTestShowtimeId).del();
      await pgDb('seat_holds').where('showtime_id', pgTestShowtimeId).del();
    };

    beforeEach(cleanupTestHolds);
    afterEach(cleanupTestHolds);

    afterAll(async () => {
      if (pgDb) {
        await pgDb.destroy();
      }
    });

    it('runs concurrency Promise.all and zero-latency expiration against live PostgreSQL when available', async () => {
      if (!pgDb || !pgApp) {
        throw new Error('PostgreSQL test app was not initialized');
      }

      const rA = await request(pgApp).get(
        `/api/v1/showtimes/${pgTestShowtimeId}/seats`,
      );
      const rB = await request(pgApp).get(
        `/api/v1/showtimes/${pgTestShowtimeId}/seats`,
      );
      const cookieA = extractGuestCookie(rA);
      const cookieB = extractGuestCookie(rB);

      const [c1, c2] = await Promise.all([
        request(pgApp)
          .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
          .set('Cookie', cookieA)
          .send({ seatIds: ['seat-E5', 'seat-E6'] }),
        request(pgApp)
          .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
          .set('Cookie', cookieB)
          .send({ seatIds: ['seat-E6', 'seat-E7'] }),
      ]);

      expect([c1.status, c2.status].sort()).toEqual([201, 409]);
      const winner = c1.status === 201 ? c1 : c2;
      const winnerHoldId = createSeatHoldResponseSchema.parse(winner.body).data
        .holdId;

      const activeCountRow = await pgDb('seat_hold_items')
        .where({
          showtime_id: pgTestShowtimeId,
          seat_id: 'seat-E6',
          is_active: true,
        })
        .count<{ count: string }[]>('* as count');
      expect(Number(activeCountRow[0].count)).toBe(1);

      await expireHoldForTestInPg(pgDb, winnerHoldId);

      const afterExp = await request(pgApp).get(
        `/api/v1/showtimes/${pgTestShowtimeId}/seats`,
      );
      expect(
        showtimeSeatsResponseSchema
          .parse(afterExp.body)
          .data.seats.find((s) => s.id === 'seat-E6')?.status,
      ).toBe('available');

      const retryHold = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', extractGuestCookie(afterExp))
        .send({ seatIds: ['seat-E6'] });
      expect(retryHold.status).toBe(201);
    });

    it('covers DELETE /api/v1/holds/:holdId (200 owner, 200 idempotent, 403 non-owner, 404 missing, 409 converted) against live PostgreSQL', async () => {
      if (!pgDb || !pgApp) {
        throw new Error('PostgreSQL test app was not initialized');
      }

      const rA = await request(pgApp).get(
        `/api/v1/showtimes/${pgTestShowtimeId}/seats`,
      );
      const rB = await request(pgApp).get(
        `/api/v1/showtimes/${pgTestShowtimeId}/seats`,
      );
      const cookieA = extractGuestCookie(rA);
      const cookieB = extractGuestCookie(rB);

      const holdA = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', cookieA)
        .send({ seatIds: ['seat-E5'] });
      expect(holdA.status).toBe(201);
      const holdAId = createSeatHoldResponseSchema.parse(holdA.body).data
        .holdId;

      // Non-owner -> 403 HOLD_FORBIDDEN
      const forbidden = await request(pgApp)
        .delete(`/api/v1/holds/${holdAId}`)
        .set('Cookie', cookieB);
      expect(forbidden.status).toBe(403);
      expect(errorSchema.parse(forbidden.body).error.code).toBe(
        'HOLD_FORBIDDEN',
      );

      // Owner -> 200 released, seat-E5 active count drops to 0
      const released1 = await request(pgApp)
        .delete(`/api/v1/holds/${holdAId}`)
        .set('Cookie', cookieA);
      expect(released1.status).toBe(200);
      expect(
        releaseSeatHoldResponseSchema.parse(released1.body).data.status,
      ).toBe('released');

      const countAfterRelease = await pgDb('seat_hold_items')
        .where({
          showtime_id: pgTestShowtimeId,
          seat_id: 'seat-E5',
          is_active: true,
        })
        .count<{ count: string }[]>('* as count');
      expect(Number(countAfterRelease[0].count)).toBe(0);

      // Owner repeat -> idempotent 200 released
      const released2 = await request(pgApp)
        .delete(`/api/v1/holds/${holdAId}`)
        .set('Cookie', cookieA);
      expect(released2.status).toBe(200);
      expect(
        releaseSeatHoldResponseSchema.parse(released2.body).data.status,
      ).toBe('released');

      // Missing UUID -> 404 HOLD_NOT_FOUND
      const missing = await request(pgApp)
        .delete(`/api/v1/holds/${randomUUID()}`)
        .set('Cookie', cookieA);
      expect(missing.status).toBe(404);
      expect(errorSchema.parse(missing.body).error.code).toBe('HOLD_NOT_FOUND');

      // Converted hold -> 409 HOLD_ALREADY_CLOSED
      const holdConv = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', cookieA)
        .send({ seatIds: ['seat-E7'] });
      expect(holdConv.status).toBe(201);
      const holdConvId = createSeatHoldResponseSchema.parse(holdConv.body).data
        .holdId;

      await pgDb('seat_holds').where({ id: holdConvId }).update({
        status: 'converted',
        converted_at: pgDb.fn.now(),
      });
      await pgDb('seat_hold_items')
        .where({ hold_id: holdConvId })
        .update({ is_active: false });

      const convertedDelete = await request(pgApp)
        .delete(`/api/v1/holds/${holdConvId}`)
        .set('Cookie', cookieA);
      expect(convertedDelete.status).toBe(409);
      expect(errorSchema.parse(convertedDelete.body).error.code).toBe(
        'HOLD_ALREADY_CLOSED',
      );
    });

    it('covers same-holder atomic replacement and conflict rollback (T020) against live PostgreSQL', async () => {
      if (!pgDb || !pgApp) {
        throw new Error('PostgreSQL test app was not initialized');
      }

      const rA = await request(pgApp).get(
        `/api/v1/showtimes/${pgTestShowtimeId}/seats`,
      );
      const rB = await request(pgApp).get(
        `/api/v1/showtimes/${pgTestShowtimeId}/seats`,
      );
      const cookieA = extractGuestCookie(rA);
      const cookieB = extractGuestCookie(rB);

      const holdA1 = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', cookieA)
        .send({ seatIds: ['seat-A1'] });
      expect(holdA1.status).toBe(201);

      // Valid replacement: seat-A1 released (0 active), seat-A2 held (1 active)
      const holdA2 = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', cookieA)
        .send({ seatIds: ['seat-A2'] });
      expect(holdA2.status).toBe(201);

      const a1Active = await pgDb('seat_hold_items')
        .where({
          showtime_id: pgTestShowtimeId,
          seat_id: 'seat-A1',
          is_active: true,
        })
        .count<{ count: string }[]>('* as count');
      const a2Active = await pgDb('seat_hold_items')
        .where({
          showtime_id: pgTestShowtimeId,
          seat_id: 'seat-A2',
          is_active: true,
        })
        .count<{ count: string }[]>('* as count');
      expect(Number(a1Active[0].count)).toBe(0);
      expect(Number(a2Active[0].count)).toBe(1);

      // Actor B holds seat-E5
      const holdB = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', cookieB)
        .send({ seatIds: ['seat-E5'] });
      expect(holdB.status).toBe(201);

      // Actor A tries switching to seat-E5 -> 409 AND transaction rollback keeps seat-A2 intact
      const conflictSwitch = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', cookieA)
        .send({ seatIds: ['seat-E5'] });
      expect(conflictSwitch.status).toBe(409);

      const a2StillActive = await pgDb('seat_hold_items')
        .where({
          showtime_id: pgTestShowtimeId,
          seat_id: 'seat-A2',
          is_active: true,
        })
        .count<{ count: string }[]>('* as count');
      expect(Number(a2StillActive[0].count)).toBe(1);
    });

    it('T053: reaps overdue seat holds and emits seat_events deltas via SeatEventBus', async () => {
      const bus = new SeatEventBus();
      const received: SeatDeltaEvent[] = [];
      const unsub = bus.subscribe(pgTestShowtimeId, (ev) => received.push(ev));
      const holdId = randomUUID();
      const createdAt = new Date(Date.now() - 10 * 60_000);
      const expiresAt = new Date(Date.now() - 5 * 60_000);

      try {
        await pgDb('seat_holds').insert({
          id: holdId,
          showtime_id: pgTestShowtimeId,
          holder_type: 'guest',
          guest_session_hash: `reaper-${holdId}`,
          status: 'active',
          created_at: createdAt,
          expires_at: expiresAt,
        });
        await pgDb('seat_hold_items').insert({
          id: randomUUID(),
          hold_id: holdId,
          showtime_id: pgTestShowtimeId,
          seat_id: 'seat-reap-1',
          seat_code: 'R1',
          seat_type: 'standard',
          seat_count: 1,
          unit_price_vnd: 75_000,
          is_active: true,
        });

        const reaped = await reapExpiredHoldsAndBookings({
          database: pgDb,
          seatEventBus: bus,
        });
        expect(reaped.expiredHolds).toBeGreaterThanOrEqual(1);

        const row = await pgDb('seat_holds').where({ id: holdId }).first();
        expect(row.status).toBe('expired');
        expect(
          received.some((e) =>
            e.changedSeats.some(
              (s) => s.seatId === 'seat-reap-1' && s.status === 'available',
            ),
          ),
        ).toBe(true);
      } finally {
        unsub();
        await pgDb('seat_holds').where({ id: holdId }).del();
      }
    });

    it('T009: persists HeldSeat.seat_count, rejects incomplete couple pairs, enforces 8-admission ceiling, cutoff, and concurrent mismatch attempts', async () => {
      if (!pgDb || !pgApp) {
        throw new Error('PostgreSQL test app was not initialized');
      }

      const rA = await request(pgApp).get(
        `/api/v1/showtimes/${pgTestShowtimeId}/seats`,
      );
      const rB = await request(pgApp).get(
        `/api/v1/showtimes/${pgTestShowtimeId}/seats`,
      );
      const cookieA = extractGuestCookie(rA);
      const cookieB = extractGuestCookie(rB);

      // 1. Valid hold with 1 single (count=1) + 1 couple (count=2) => expectedTicketCount 3
      const coupleHold = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', cookieA)
        .send({ seatIds: ['seat-A1', 'seat-H3-H4'], expectedTicketCount: 3 });
      expect(coupleHold.status).toBe(201);
      const holdId = createSeatHoldResponseSchema.parse(coupleHold.body).data
        .holdId;

      const items = await pgDb('seat_hold_items')
        .where({ hold_id: holdId, is_active: true })
        .select('seat_id', 'seat_count');
      const countBySeat = new Map(
        items.map((row) => [String(row.seat_id), Number(row.seat_count)]),
      );
      expect(countBySeat.get('seat-A1')).toBe(1);
      expect(countBySeat.get('seat-H3-H4')).toBe(2);

      // 2. Concurrent mismatch attempts must fail with SEAT_COUNT_MISMATCH without holding seats
      const [m1, m2] = await Promise.all([
        request(pgApp)
          .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
          .set('Cookie', cookieB)
          .send({ seatIds: ['seat-A2'], expectedTicketCount: 2 }),
        request(pgApp)
          .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
          .set('Cookie', cookieB)
          .send({ seatIds: ['seat-H1-H2'], expectedTicketCount: 1 }),
      ]);
      expect(m1.status).toBe(400);
      expect(errorSchema.parse(m1.body).error.code).toBe('SEAT_COUNT_MISMATCH');
      expect(m2.status).toBe(400);
      expect(errorSchema.parse(m2.body).error.code).toBe('SEAT_COUNT_MISMATCH');

      // 3. 8-admission ceiling: 7 singles + 1 couple = 9 rejected
      const overCeiling = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', cookieB)
        .send({
          seatIds: [
            'seat-A2',
            'seat-A3',
            'seat-A4',
            'seat-A5',
            'seat-A6',
            'seat-A7',
            'seat-B1',
            'seat-H1-H2',
          ],
          expectedTicketCount: 9,
        });
      expect(overCeiling.status).toBe(400);
      expect(errorSchema.parse(overCeiling.body).error.code).toBe(
        'VALIDATION_ERROR',
      );

      // 4. Online sales cutoff (<= 15m before start) rejected in PG
      const cutoffShowtimeId = `pg-cutoff-${randomUUID()}`;
      const baseProvided =
        await new SeededSeatLayoutProvider().getShowtimeLayout(
          'demo-showtime-01',
        );
      const cutoffApp = createApp({
        bookingsRepository: new PgBookingsRepository(pgDb),
        seatLayoutProvider: new SeededSeatLayoutProvider([
          {
            ...baseProvided!.layout,
            showtimeId: cutoffShowtimeId,
            startsAtIso: new Date(Date.now() + 10 * 60_000).toISOString(),
          },
        ]),
      });
      const closed = await request(cutoffApp)
        .post(`/api/v1/showtimes/${cutoffShowtimeId}/holds`)
        .send({ seatIds: ['seat-A2'], expectedTicketCount: 1 });
      expect(closed.status).toBe(409);
      expect(errorSchema.parse(closed.body).error.code).toBe(
        'ONLINE_SALES_CLOSED',
      );

      // 5. Hold expiry immediately releases couple seat in PG
      await expireHoldForTestInPg(pgDb, holdId);
      const retryCouple = await request(pgApp)
        .post(`/api/v1/showtimes/${pgTestShowtimeId}/holds`)
        .set('Cookie', cookieB)
        .send({ seatIds: ['seat-H3-H4'], expectedTicketCount: 2 });
      expect(retryCouple.status).toBe(201);
    });

    it('races createBookingFromHold against createOrReplaceHoldAtomic on the same seat without PostgreSQL deadlocks (40P01)', async () => {
      if (!pgDb || !pgApp) {
        throw new Error('PostgreSQL test app was not initialized');
      }

      const pgRepo = new PgBookingsRepository(pgDb);
      const startsAt = new Date(Date.now() + 2 * 60 * 60_000);
      const actorA = {
        holderType: 'guest' as const,
        userId: null,
        guestSessionHash: `race-a-${randomUUID()}`,
      };
      const actorB = {
        holderType: 'guest' as const,
        userId: null,
        guestSessionHash: `race-b-${randomUUID()}`,
      };
      const targetSeat = {
        id: 'seat-E5',
        code: 'E5',
        row: 'E',
        col: 5,
        type: 'vip' as const,
        priceVnd: 95_000,
        seatCount: 1 as const,
      };

      const holdA = await pgRepo.createOrReplaceHoldAtomic({
        showtimeId: pgTestShowtimeId,
        startsAt,
        actor: actorA,
        seats: [targetSeat],
      });

      const [checkoutOutcome, holdOutcome] = await Promise.allSettled([
        pgRepo.createBookingFromHold({
          holdId: holdA.holdId,
          startsAt,
          showtimeSnapshot: {
            showtimeId: pgTestShowtimeId,
            movieId: 'movie-pg-race',
            movieTitle: 'PG Race Movie',
            ageRating: 'P',
            formatLabel: '2D',
            cinemaId: 'cinema-pg-race',
            cinemaName: 'PG Race Cinema',
            roomName: 'Room 1',
            startsAtIso: startsAt.toISOString(),
          },
          context: {
            auth: null,
            guestSessionHash: actorA.guestSessionHash,
          },
          customerName: 'Race Actor A',
          customerEmail: 'race-a@skycinema.vn',
          customerPhone: '0901234567',
          combos: [],
        }),
        pgRepo.createOrReplaceHoldAtomic({
          showtimeId: pgTestShowtimeId,
          startsAt,
          actor: actorB,
          seats: [targetSeat],
        }),
      ]);

      for (const outcome of [checkoutOutcome, holdOutcome]) {
        if (outcome.status === 'rejected') {
          expect((outcome.reason as { code?: string })?.code).not.toBe('40P01');
        }
      }

      expect(
        [checkoutOutcome.status, holdOutcome.status].filter(
          (s) => s === 'fulfilled',
        ).length,
      ).toBe(1);
      if (
        checkoutOutcome.status === 'fulfilled' &&
        holdOutcome.status === 'rejected'
      ) {
        expect(holdOutcome.reason).toMatchObject({
          status: 409,
          code: 'SEAT_CONFLICT',
        });
      }

      const activeHoldItems = await pgDb('seat_hold_items')
        .where({
          showtime_id: pgTestShowtimeId,
          seat_id: targetSeat.id,
          is_active: true,
        })
        .count<{ count: string }[]>('* as count');
      const activeBookingSeats = await pgDb('booking_seats')
        .where({
          showtime_id: pgTestShowtimeId,
          seat_id: targetSeat.id,
          is_active: true,
        })
        .count<{ count: string }[]>('* as count');
      expect(
        Number(activeHoldItems[0].count) + Number(activeBookingSeats[0].count),
      ).toBeLessThanOrEqual(1);
    });
  },
);
