import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_CINEMA_UNIT_PRICE } from '@skycinema/contracts';
import { createApp } from '../../services/core/src/app';
import { signAccessToken } from '../../services/core/src/modules/auth';
import {
  databaseUrl,
  demoCinemaId,
  demoRoomId,
  demoRoomPath,
  layoutPath,
  root,
  setupCinemasTestEnv,
} from './cinemas-test-env';

describe.skipIf(!databaseUrl)('Cinemas scheduling with PostgreSQL', () => {
  let env: Awaited<ReturnType<typeof setupCinemasTestEnv>>;
  let database: typeof env.database;
  let createRoom: typeof env.createRoom;

  beforeAll(async () => {
    env = await setupCinemasTestEnv();
    ({ database, createRoom } = env);
  }, 20_000);

  afterAll(async () => {
    await env?.teardown();
  });

  describe('Scheduling with JWT and PostgreSQL', () => {
    const path = '/api/v1/admin/showtimes';
    const publicPath = '/api/v1/showtimes';
    const combos = '/api/v1/admin/combos';
    const movieId = '00000000-0000-4000-8000-000000000301';
    const input = {
      movieId,
      roomId: demoRoomId,
      format: '2D',
      startsAtIso: '2040-01-01T19:30:00+07:00',
    };
    const prices = { standard: 75000, vip: 95000, couple: 190000 };
    let core: ReturnType<typeof createApp>;
    let manager: string, adminToken: string, other: string;
    async function token(
      role: 'admin' | 'manager' | 'customer',
      cinemaIds: string[] = [],
    ) {
      return (
        'Bearer ' +
        (
          await signAccessToken({
            userId:
              role === 'admin'
                ? '00000000-0000-4000-8000-000000000001'
                : role === 'manager'
                  ? '00000000-0000-4000-8000-000000000002'
                  : '00000000-0000-4000-8000-000000000004',
            role,
            cinemaIds,
          })
        ).accessToken
      );
    }
    beforeAll(async () => {
      core = createApp({ database });
      adminToken = await token('admin');
      manager = await token('manager', [demoCinemaId]);
      other = await token('manager', [randomUUID()]);
    });
    function api(
      method: 'post' | 'get' | 'patch' | 'put',
      url: string,
      auth = manager,
    ) {
      return request(core)[method](url).set('Authorization', auth);
    }
    it('restricts manager reads to assigned cinemas and reserves edits for admin', async () => {
      await api('get', root)
        .expect(200)
        .expect((r) =>
          expect(r.body.data.map((c: { id: string }) => c.id)).toEqual([
            demoCinemaId,
          ]),
        );
      await api('get', root + demoRoomPath, other).expect(404);
      await api('patch', root + demoRoomPath)
        .send({ name: 'X' })
        .expect(403);
      await api('get', root, await token('customer')).expect(403);
      await api('get', root, adminToken).expect(200);
    });
    it('rejects stale manager access after lock, demotion or removal from the cinema', async () => {
      const id = '00000000-0000-4000-8000-000000000002';
      const user = database('users').where({ id });
      const assignment = database('user_cinema_assignments').where({
        user_id: id,
      });
      try {
        await user.clone().update({ status: 'locked' });
        await api('post', path).send(input).expect(403);
        await user.clone().update({ status: 'active', role: 'customer' });
        await api('get', root).expect(403);
        await user.clone().update({ role: 'manager' });
        await assignment.clone().del();
        await api('post', path).send(input).expect(404);
        await api('get', root)
          .expect(200)
          .expect((r) => expect(r.body.data).toEqual([]));
      } finally {
        await user.update({ status: 'active', role: 'manager' });
        await database('user_cinema_assignments')
          .insert({
            user_id: id,
            cinema_id: demoCinemaId,
            assigned_by: '00000000-0000-4000-8000-000000000001',
          })
          .onConflict(['user_id', 'cinema_id'])
          .ignore();
      }
    });
    it('preserves maintenance flags, counts sellable places and freezes them at sale', async () => {
      const room = await createRoom(demoCinemaId, 'MAINTENANCE');
      const url = root + '/' + demoCinemaId + '/rooms/' + room.id + '/seats';
      const standard = { row: 'A', col: 1, type: 'standard' };
      const pair = { row: 'B', col: 1, type: 'couple' };
      const save = (version: number, seats: object[]) =>
        api('put', url, adminToken).send({ version, seats });
      const unavailable = { ...standard, isAvailable: false };
      const blockedPair = { ...pair, isAvailable: false };
      const first = await save(0, [unavailable, blockedPair]).expect(200);
      expect(first.body.data).toMatchObject({
        capacity: 3,
        sellableCapacity: 0,
        version: 1,
      });
      const created = await api('post', path)
        .send({
          ...input,
          roomId: room.id,
          startsAtIso: '2041-09-20T12:00:00Z',
        })
        .expect(201);
      const showUrl = path + '/' + created.body.data.id;
      await api('put', showUrl + '/prices', adminToken)
        .send(prices)
        .expect(200);
      await api('patch', showUrl).send({ status: 'on_sale' }).expect(409);
      const unchanged = await save(1, [standard, pair]).expect(200);
      expect(unchanged.body.data).toMatchObject({
        sellableCapacity: 0,
        version: 1,
      });
      const restored = await save(1, [
        unavailable,
        { ...pair, isAvailable: true },
      ]).expect(200);
      expect(restored.body.data).toMatchObject({
        capacity: 3,
        sellableCapacity: 2,
        version: 2,
        seats: [
          { isAvailable: false },
          { id: first.body.data.seats[1].id, isAvailable: true },
        ],
      });
      const sale = await api('patch', showUrl)
        .send({ status: 'on_sale' })
        .expect(200);
      expect(sale.body.data).toMatchObject({
        capacityAtSale: 2,
        minPriceVnd: prices.couple,
      });
      await save(2, [unavailable, blockedPair]).expect(409);
      expect(
        (
          await database('cinema_report_showtimes')
            .where({ showtime_id: created.body.data.id })
            .first()
        ).capacity_at_sale,
      ).toBe(2);
    });

    it('allows scheduling an imported TMDB draft but requires activation for sale', async () => {
      const trx = await database.transaction();
      try {
        const film = await trx('movies').where({ status: 'draft' }).first('id');
        await trx('movies')
          .where({ id: film.id })
          .update({ tmdb_id: 21001001 });
        const client = request(createApp({ database: trx }));
        const films = await client
          .get(path + '/films?pageSize=100')
          .set('Authorization', manager)
          .expect(200);
        expect(films.body.data).toContainEqual(
          expect.objectContaining({
            id: film.id,
            status: 'draft',
            tmdbId: 21001001,
          }),
        );
        const res = await client
          .post(path)
          .set('Authorization', manager)
          .send({
            ...input,
            movieId: film.id,
            startsAtIso: '2043-11-20T12:00:00Z',
          })
          .expect(201);
        const url = path + '/' + res.body.data.id;
        await client
          .put(url + '/prices')
          .set('Authorization', adminToken)
          .send(prices)
          .expect(200);
        const open = () =>
          client
            .patch(url)
            .set('Authorization', manager)
            .send({ status: 'on_sale' });
        await open().expect(409);
        await trx('movies').where({ id: film.id }).update({ status: 'active' });
        await open().expect(200);
      } finally {
        await trx.rollback();
      }
    });
    it('prices a mixed booking by ticket category and persists the student pair on checkout', async () => {
      const room = await createRoom(demoCinemaId, 'TICKET-RATES');
      const url = root + '/' + demoCinemaId + '/rooms/' + room.id + '/seats';
      const layout = await api('put', url, adminToken)
        .send({
          version: 0,
          seats: ['standard', 'vip', 'couple', 'couple'].map((type, i) => ({
            row: 'A',
            col: i + 1,
            type,
          })),
        })
        .expect(200);
      const [adult, student, pair, adultPair] = layout.body.data.seats.map(
        (s: { id: string }) => s.id,
      );
      const show = await api('post', path)
        .send({
          ...input,
          roomId: room.id,
          startsAtIso: '2042-09-20T12:00:00Z',
        })
        .expect(201);
      const adminUrl = path + '/' + show.body.data.id;
      const rates = {
        adult: 92000,
        adultCouple: 180000,
        student: 59000,
        studentCouple: 115000,
      };
      await api('put', adminUrl + '/prices', adminToken)
        .send({ ...rates, studentCouple: 0 })
        .expect(400);
      await api('put', adminUrl + '/prices', adminToken)
        .send(rates)
        .expect(200);
      const sale = await api('patch', adminUrl)
        .send({ status: 'on_sale' })
        .expect(200);
      expect(sale.body.data).toMatchObject({
        prices: rates,
        minPriceVnd: 59000,
      });
      const guest = request.agent(createApp({ database }));
      const base = '/api/v1/showtimes/' + show.body.data.id;
      for (const studentSeatIds of [[pair], [adult, adult]])
        await guest
          .post(base + '/holds')
          .send({ seatIds: [adult], studentSeatIds })
          .expect(400);
      const hold = await guest
        .post(base + '/holds')
        .send({
          seatIds: [adult, student, pair, adultPair],
          studentSeatIds: [student, pair],
          expectedTicketCount: 6,
        })
        .expect(201);
      expect(hold.body.data.subtotalVnd).toBe(446000);
      const state = await guest.get(base + '/seats').expect(200);
      expect(state.body.data.activeHold.studentSeatIds.sort()).toEqual(
        [student, pair].sort(),
      );
      const order = await guest
        .post('/api/v1/bookings')
        .send({
          holdId: hold.body.data.holdId,
          customerName: 'Nguyễn An',
          customerPhone: '0901234567',
          customerEmail: 'an@example.com',
          combos: [],
        })
        .expect(201);
      expect(order.body.data.seatsSubtotalVnd).toBe(446000);
      expect(order.body.data.seats).toContainEqual(
        expect.objectContaining({
          seatId: pair,
          isStudent: true,
          seatCount: 2,
          unitPriceVnd: 115000,
        }),
      );
    });
    it('lets only admins save valid positions for a room in the specified cinema', async () => {
      const room = await createRoom(demoCinemaId, 'LAYOUT');
      const url = root + '/' + demoCinemaId + '/rooms/' + room.id + '/seats';
      const first = { row: 'A', col: 1, type: 'standard' };
      const pair = { row: 'A', col: 3, type: 'couple' };
      const body = {
        version: 0,
        seats: [pair, first, { row: 'A', col: 4, type: 'vip' }],
      };
      await api('put', url).send(body).expect(403);
      await api('put', url.replace(demoCinemaId, randomUUID()), adminToken)
        .send(body)
        .expect(404);
      for (const seats of [
        [],
        [first, first],
        [{ ...first, col: 101 }],
        [{ ...first, row: 'A1' }],
        [{ ...first, type: 'unknown' }],
        [{ ...first, isAvailable: 'false' }],
        [{ ...first, code: 'A1' }],
      ])
        await api('put', url, adminToken)
          .send({ version: 0, seats })
          .expect(400);
      const saved = (await api('put', url, adminToken).send(body).expect(200))
        .body.data;
      expect(saved).toMatchObject({
        version: 1,
        capacity: 4,
        locked: false,
        seats: [
          { code: 'A1' },
          { code: 'A2-A3', col: 3, seatCount: 2 },
          { code: 'A4' },
        ],
      });
      const results = await Promise.all(
        ['vip', 'standard'].map((type) =>
          api('put', url, adminToken).send({
            version: 1,
            seats: [first, { ...pair, type }],
          }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(results.find((r) => r.status === 409)?.body.error.code).toBe(
        'STALE_LAYOUT',
      );
      const updated = (await api('get', url).expect(200)).body.data;
      expect(updated).toMatchObject({
        capacity: 2,
        version: 2,
        seats: [{ id: saved.seats[0].id }, { code: 'A2' }],
      });
      const draft = (
        await api('post', path)
          .send({
            ...input,
            roomId: room.id,
            startsAtIso: '2041-02-14T04:00:00Z',
          })
          .expect(201)
      ).body.data;
      await api('put', path + '/' + draft.id + '/prices', adminToken)
        .send(prices)
        .expect(200);
      await api('patch', path + '/' + draft.id)
        .send({ status: 'on_sale' })
        .expect(200);
      const locked = await api('put', url, adminToken)
        .send({ ...body, version: 2 })
        .expect(409);
      expect(locked.body.error.code).toBe('LAYOUT_LOCKED');
      expect((await api('get', url)).body.data).toEqual({
        ...updated,
        locked: true,
      });
    });

    it('lists active movie choices with pagination', async () => {
      await api('get', path + '/films?pageSize=1')
        .expect(200)
        .expect((r) => expect(r.body.data).toHaveLength(1));
      await api('get', path + '/films?pageSize=101').expect(400);
    });
    it('refuses unauthorized, invalid, past or out-of-scope screenings', async () => {
      await request(core).get(path).expect(401);
      await api('post', path, other).send(input).expect(404);
      await api('post', path)
        .send({ ...input, endsAtIso: input.startsAtIso })
        .expect(400);
      await api('post', path)
        .send({ ...input, startsAtIso: '2000-01-01T00:00:00Z' })
        .expect(400);
      await api('get', path + '?status=bogus').expect(400);
    });
    it('lets just one concurrent request reserve a time slot', async () => {
      const data = { ...input, startsAtIso: '2040-01-03T12:00:00Z' };
      const result = await Promise.all(
        [1, 2].map(() => api('post', path).send(data)),
      );
      expect(result.map((r) => r.status).sort()).toEqual([201, 409]);
    });
    it('computes duration, rejects overlapping edits and permits cancellation of drafts', async () => {
      const {
        body: { data },
      } = await api('post', path)
        .send({ ...input, startsAtIso: '2040-01-04T12:00:00Z' })
        .expect(201);
      const url = path + '/' + data.id;
      expect(data.endsAtIso).toBe('2040-01-04T13:43:00.000Z');
      await api('post', path)
        .send({ ...input, startsAtIso: '2040-01-04T15:00:00Z' })
        .expect(201);
      await api('patch', url)
        .send({ startsAtIso: '2040-01-04T14:30:00Z' })
        .expect(409);
      await api('patch', url).send({ format: 'IMAX' }).expect(200);
      await api('patch', url).send({ status: 'cancelled' }).expect(200);
      await api('patch', url).send({ status: 'on_sale' }).expect(409);
    });
    it('keeps the booked interval across midnight and later movie edits', async () => {
      const created = await api('post', path)
        .send({ ...input, startsAtIso: '2040-02-10T22:00:00+07:00' })
        .expect(201);
      const id = created.body.data.id;
      const url = path + '/' + id;
      const updated = await api('patch', url)
        .send({ startsAtIso: '2040-02-10T23:30:00+07:00' })
        .expect(200);
      const endsAtIso = '2040-02-10T18:13:00.000Z'; // 01:13 on February 11 in Vietnam
      expect(updated.body.data.endsAtIso).toBe(endsAtIso);
      await api('post', path)
        .send({ ...input, startsAtIso: '2040-02-11T01:12:00+07:00' })
        .expect(409);
      await api('post', path)
        .send({ ...input, startsAtIso: endsAtIso })
        .expect(201);
      await api('put', url + '/prices', adminToken)
        .send(prices)
        .expect(200);
      await api('patch', url).send({ status: 'on_sale' }).expect(200);

      const movie = database('movies').where({ id: movieId });
      const duration = updated.body.data.durationMinutes;
      try {
        await movie.clone().update({ duration_minutes: duration + 15 });
        const schedule = await request(core)
          .get(publicPath)
          .query({ date: '2040-02-10', movieId })
          .expect(200);
        expect(schedule.body.data).toMatchObject([
          { id, durationMinutes: duration, endsAtIso },
        ]);
        const layout = await request(core).get(layoutPath(id)).expect(200);
        expect(layout.body.data.durationMinutes).toBe(duration);
      } finally {
        await movie.update({ duration_minutes: duration });
      }
    });
    it('publishes real UUIDs only after pricing and locks the opened schedule', async () => {
      const {
        body: { data },
      } = await api('post', path).send(input).expect(201);
      const url = path + '/' + data.id;
      const sale = { status: 'on_sale' };
      await api('patch', url, other).send(sale).expect(404);
      await api('patch', url).send(sale).expect(409);
      await api('put', url + '/prices')
        .send(prices)
        .expect(403);
      await api('put', url + '/prices', adminToken)
        .send({ ...prices, vip: -1 })
        .expect(400);
      for (const vip of [0, MAX_CINEMA_UNIT_PRICE + 1]) {
        await api('put', url + '/prices', adminToken)
          .send({ ...prices, vip })
          .expect(400);
      }
      await api('put', url + '/prices', adminToken)
        .send(prices)
        .expect(200);
      await api('patch', url).send(sale).expect(200);
      await api('patch', url).send({ format: '3D' }).expect(409);
      await api('put', url + '/prices', adminToken)
        .send(prices)
        .expect(409);
      await api('patch', url).send({ status: 'completed' }).expect(409);
      const filters = {
        date: '2040-01-01',
        format: '2D',
        movieId,
        cinemaId: demoCinemaId,
      };
      const result = await request(core)
        .get(publicPath)
        .query({ ...filters, fromTime: '19:30', toTime: '20:00' })
        .expect(200);
      expect(result.body.data).toMatchObject([
        { id: data.id, minPriceVnd: 75000, capacityAtSale: 10 },
      ]);
      await request(core)
        .get(publicPath)
        .query({ ...filters, toTime: '19:30' })
        .expect(200)
        .expect((r) => expect(r.body.data).toEqual([]));
      await api('get', path, other)
        .expect(200)
        .expect((r) => expect(r.body.data).toEqual([]));
      const seats = await request(core)
        .get(publicPath + '/' + data.id + '/seats')
        .expect(200);
      expect(seats.body.data.seats).toContainEqual(
        expect.objectContaining({ priceVnd: 190000, seatCount: 2 }),
      );
      const hold = await request(core)
        .post(publicPath + '/' + data.id + '/holds')
        .send({ seatIds: ['00000000-0000-4000-8000-000000000607'] })
        .expect(201);
      expect(hold.body.data.subtotalVnd).toBe(190000);
      for (const endpoint of [root + demoRoomPath, root + '/' + demoCinemaId]) {
        await api('patch', endpoint, adminToken)
          .send({ isActive: false })
          .expect(409)
          .expect((r) => expect(r.body.error.code).toBe('CINEMA_IN_USE'));
      }
      await request(core).get(layoutPath(data.id)).expect(200);
    });
    it('prevents an early start and closing a cinema or room during sales', async () => {
      const draft = await api('post', path)
        .send({ ...input, startsAtIso: '2042-04-17T15:00:00Z' })
        .expect(201);
      const url = path + '/' + draft.body.data.id;
      await api('put', url + '/prices', adminToken)
        .send(prices)
        .expect(200);
      await api('patch', url).send({ status: 'on_sale' }).expect(200);
      const early = await api('patch', url)
        .send({ status: 'started' })
        .expect(409);
      expect(early.body.error.code).toBe('TOO_EARLY');
      for (const target of [root + '/' + demoCinemaId, root + demoRoomPath]) {
        const result = await api('patch', target, adminToken)
          .send({ isActive: false })
          .expect(409);
        expect(result.body.error.code).toBe('CINEMA_IN_USE');
      }
    });

    it('uses the Vietnam release day on create, edit and opening, including advance sales', async () => {
      const trx = await database.transaction();
      try {
        const server = createApp({ database: trx });
        const film = trx('movies').where({ id: movieId });
        await film.clone().update({ release_date: '2045-05-12' });
        const create = (startsAtIso: string) =>
          request(server)
            .post(path)
            .set('Authorization', manager)
            .send({ ...input, startsAtIso });
        const early = '2045-05-11T16:59:59Z';
        const midnight = '2045-05-11T17:00:00Z';
        expect((await create(early).expect(400)).body.error.code).toBe(
          'BEFORE_RELEASE',
        );
        const draft = await create(midnight).expect(201);
        const url = path + '/' + draft.body.data.id;
        const patch = (body: object) =>
          request(server).patch(url).set('Authorization', manager).send(body);
        await patch({ startsAtIso: early }).expect(400);
        await request(server)
          .put(url + '/prices')
          .set('Authorization', adminToken)
          .send(prices)
          .expect(200);
        await film.clone().update({ release_date: '2045-05-13' });
        expect(
          (await patch({ status: 'on_sale' }).expect(400)).body.error.code,
        ).toBe('BEFORE_RELEASE');
        await patch({ startsAtIso: '2045-05-13T00:00:00+07:00' }).expect(200);
        await patch({ status: 'on_sale' }).expect(200);
      } finally {
        await trx.rollback();
      }
    });

    it('rejects overlapping running states and prevents finishing early', async () => {
      const room = await createRoom(demoCinemaId, 'RUNNING');
      await api(
        'put',
        root + '/' + demoCinemaId + '/rooms/' + room.id + '/seats',
        adminToken,
      )
        .send({ version: 0, seats: [{ row: 'A', col: 1, type: 'standard' }] })
        .expect(200);
      const now = Date.now();
      const [previous, current] = await database('showtimes')
        .insert(
          [-120, -10].map((offset) => ({
            movie_id: movieId,
            room_id: room.id,
            format: '2D',
            status: 'on_sale',
            starts_at: new Date(now + offset * 60000),
            ends_at: new Date(now + (offset + 98) * 60000),
          })),
        )
        .returning('id');
      await database('showtimes')
        .where({ id: previous.id })
        .update({ status: 'started' });
      const url = path + '/' + current.id;
      const busy = await api('patch', url)
        .send({ status: 'started' })
        .expect(409);
      expect(busy.body.error.code).toBe('ROOM_IN_USE');
      await api('patch', path + '/' + previous.id)
        .send({ status: 'completed' })
        .expect(200);
      const results = await Promise.all(
        [1, 2].map(() => api('patch', url).send({ status: 'started' })),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const early = await api('patch', url)
        .send({ status: 'completed' })
        .expect(409);
      expect(early.body.error.code).toBe('TOO_EARLY');
    });

    it('confirms a missed screening after its end without starting it or changing capacity', async () => {
      const room = await createRoom(demoCinemaId, 'LIFECYCLE');
      const seatUrl =
        root + '/' + demoCinemaId + '/rooms/' + room.id + '/seats';
      await api('put', seatUrl, adminToken)
        .send({ version: 0, seats: [{ row: 'A', col: 1, type: 'couple' }] })
        .expect(200);
      const [screening] = await database('showtimes')
        .insert({
          movie_id: movieId,
          room_id: room.id,
          format: '3D',
          status: 'on_sale',
          starts_at: new Date(Date.now() - 120 * 60000),
          ends_at: new Date(Date.now() - 22 * 60000),
        })
        .returning('id');
      const url = path + '/' + screening.id;
      await api('patch', url, other).send({ status: 'started' }).expect(404);
      const overdue = async () =>
        (
          await api('get', path + '?status=overdue&pageSize=100').expect(200)
        ).body.data.map((s: { id: string }) => s.id);
      expect(await overdue()).toContain(screening.id);
      await api('get', url + '/cancel-preview', other).expect(404);
      const late = await api('patch', url)
        .send({ status: 'started' })
        .expect(409);
      expect(late.body.error.code).toBe('SHOWTIME_ENDED');
      await api('patch', url, other).send({ status: 'completed' }).expect(404);
      expect((await api('get', seatUrl)).body.data.locked).toBe(true);
      await api('patch', url).send({ status: 'cancelled' }).expect(409);
      const end = await api('patch', url)
        .send({ status: 'completed' })
        .expect(200);
      expect(await overdue()).not.toContain(screening.id);
      expect(end.body.data).toMatchObject({
        status: 'completed',
        capacityAtSale: 2,
      });
      await api('patch', url).send({ status: 'on_sale' }).expect(409);
      await api('put', seatUrl, adminToken)
        .send({ version: 1, seats: [{ row: 'A', col: 1, type: 'vip' }] })
        .expect(200);
      const report = await database('cinema_report_showtimes')
        .where({ showtime_id: screening.id })
        .first();
      expect(report.capacity_at_sale).toBe(2);
    });

    it('rejects inverted time windows and invalid days', async () => {
      await request(core)
        .get(publicPath + '?fromTime=21:00&toTime=12:00')
        .expect(400);
      await request(core)
        .get(publicPath + '?date=2040-02-31')
        .expect(400);
    });
    it('copies admin defaults into new manager drafts without repricing existing sales', async () => {
      const api = (
        method: 'get' | 'put' | 'post' | 'patch',
        endpoint: string,
        auth = manager,
      ) => request(env.app)[method](endpoint).set('Authorization', auth);
      const url = root + '/' + demoCinemaId + '/default-prices';
      const elsewhere = await env.createCinema('PRICE-SCOPE');
      const room = await createRoom(elsewhere.id, 'ROOM');
      await api('get', root + '/' + elsewhere.id + '/default-prices').expect(
        404,
      );
      await api('get', url).expect(200, { data: null });
      await api('put', url).send(prices).expect(403);
      await api('put', url, adminToken)
        .send({ ...prices, standard: 0 })
        .expect(400);
      await api('put', url, adminToken).send(prices).expect(200);
      await api('get', url).expect(200, { data: prices });
      const draft = await api('post', path)
        .send({ ...input, startsAtIso: '2047-05-01T10:00:00Z' })
        .expect(201);
      const target = path + '/' + draft.body.data.id;
      expect(draft.body.data.prices).toEqual(prices);
      await api('patch', target, adminToken)
        .send({ roomId: room.id })
        .expect(400);
      const changed = { ...prices, standard: 81000 };
      await api('put', url, adminToken).send(changed).expect(200);
      const opened = await api('patch', target)
        .send({ status: 'on_sale' })
        .expect(200);
      expect(opened.body.data.prices).toEqual(prices);
      const second = await api('post', path)
        .send({ ...input, startsAtIso: '2047-05-02T10:00:00Z' })
        .expect(201);
      expect(second.body.data.prices).toEqual(changed);
      const separate = await api('post', path, adminToken)
        .send({ ...input, roomId: room.id })
        .expect(201);
      expect(separate.body.data.prices).toEqual({});
    });

    it('seeds combos once, prevents duplicates and hides inactive items', async () => {
      const data = {
        cinemaId: demoCinemaId,
        code: 'TEST',
        name: 'Bắp',
        priceVnd: 50000,
      };
      const publicCombos = '/api/v1/combos?cinemaId=' + demoCinemaId;
      for (let i = 0; i < 2; i++)
        await database.seed.run({ specific: '007_combos.cjs' });
      await request(core).get('/api/v1/combos').expect(400);
      await api('post', combos).send(data).expect(403);
      const result = await api('post', combos, adminToken)
        .send(data)
        .expect(201);
      await api('post', combos, adminToken).send(data).expect(409);
      const url = combos + '/' + result.body.data.id;
      await api('patch', url, adminToken).send({ priceVnd: -1 }).expect(400);
      await api('patch', url, adminToken)
        .send({ priceVnd: MAX_CINEMA_UNIT_PRICE + 1 })
        .expect(400);
      await api('patch', url, adminToken).send({ isActive: false }).expect(200);
      await request(core)
        .get(publicCombos)
        .expect(200)
        .expect((r) => expect(r.body.data).toHaveLength(2));
      await api('get', combos + '?cinemaId=' + demoCinemaId, adminToken)
        .expect(200)
        .expect((r) => expect(r.body.data).toHaveLength(3));
      await api('get', combos, adminToken).expect(400);
    });
  });
});
