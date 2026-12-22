import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

  const networkId = (n: number) =>
    '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  it('skips fully unavailable rooms across seed runs and resumes after maintenance', async () => {
    const trx = await database.transaction();
    try {
      await trx('showtimes')
        .whereIn('id', [701, 702, 703].map(networkId))
        .del();
      await trx('seats')
        .where({ room_id: demoRoomId })
        .update({ is_available: false });
      await trx.seed.run();
      expect(
        await trx('showtimes').where({ room_id: demoRoomId }),
      ).toHaveLength(0);
      const blocked = networkId(502);
      const existing = () =>
        trx('showtimes')
          .where({ room_id: blocked })
          .orderBy('id')
          .select('id', 'capacity_at_sale');
      const before = await existing();
      expect(before.length).toBeGreaterThan(0);
      await trx('seats')
        .where({ room_id: blocked })
        .update({ is_available: false });
      await trx('seats')
        .where({ room_id: demoRoomId, code: 'C1-C2' })
        .update({ is_available: true });
      await trx.seed.run();
      expect(await existing()).toEqual(before);
      const resumed = await trx('showtimes')
        .where({ room_id: demoRoomId })
        .select('capacity_at_sale');
      expect(resumed.length).toBeGreaterThan(4);
      expect(resumed.every((row) => row.capacity_at_sale === 2)).toBe(true);
    } finally {
      await trx.rollback();
    }
  });

  it('runs the manager demo and shares the same sellable seats with bookings and reporting', async () => {
    const trx = await database.transaction();
    try {
      const demo = createApp({ database: trx });
      await trx.seed.run({ specific: '007_combos.cjs' });
      const seed = () =>
        trx.seed.run({ specific: '010_showtime_operations_demo.cjs' });
      await seed();
      const login = async () => {
        const res = await request(demo)
          .post('/api/v1/auth/login')
          .send({ email: 'manager@skycinema.demo', password: 'SkyCinema@2026' })
          .expect(200);
        return 'Bearer ' + res.body.data.accessToken;
      };
      let token = await login();
      const managerRoom = await request(demo)
        .get(root + '/' + demoCinemaId + '/rooms/' + networkId(506) + '/seats')
        .set('Authorization', token)
        .expect(200);
      expect(managerRoom.body.data).toMatchObject({
        capacity: 10,
        sellableCapacity: 9,
        locked: true,
      });

      const show = '/api/v1/showtimes/' + networkId(705);
      const guest = request.agent(demo);
      const layout = await guest.get(show + '/seat-layout').expect(200);
      expect(layout.body.data.seats).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'A2',
            id: networkId(622),
            isAvailable: false,
          }),
          expect.objectContaining({ code: 'A1', priceVnd: 75_000 }),
          expect.objectContaining({ code: 'B1', priceVnd: 95_000 }),
          expect.objectContaining({
            code: 'C1-C2',
            seatCount: 2,
            priceVnd: 190_000,
          }),
        ]),
      );
      const combos = await guest
        .get('/api/v1/combos')
        .query({ cinemaId: demoCinemaId })
        .expect(200);
      expect(combos.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'SOLO', priceVnd: 65_000 }),
          expect.objectContaining({ code: 'DUO', priceVnd: 95_000 }),
        ]),
      );
      const map = await guest.get(show + '/seats').expect(200);
      expect(map.body.data.seats).toContainEqual(
        expect.objectContaining({ id: networkId(622), status: 'unavailable' }),
      );
      const refused = await guest
        .post(show + '/holds')
        .send({ seatIds: [networkId(621), networkId(622)] })
        .expect(409);
      expect(refused.body.error.code).toBe('SEAT_UNAVAILABLE');
      await guest
        .post(show + '/holds')
        .send({ seatIds: [networkId(621)] })
        .expect(201);

      const change = (status: string) =>
        request(demo)
          .patch('/api/v1/admin/showtimes/' + networkId(706))
          .set('Authorization', token)
          .send({ status });
      const opened = await change('on_sale').expect(200);
      const early = await change('started').expect(409);
      expect(early.body.error.code).toBe('TOO_EARLY');

      // Keep real PostgreSQL and authentication, advance only the application's clock.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(opened.body.data.startsAtIso));
      token = await login();
      await change('started').expect(200);
      vi.setSystemTime(new Date(opened.body.data.endsAtIso));
      token = await login();
      await change('completed').expect(200);
      await seed();
      const rows = await trx('cinema_report_showtimes')
        .where({ room_id: networkId(506), cinema_id: demoCinemaId })
        .select('showtime_id', 'status', 'capacity_at_sale')
        .orderBy('showtime_id');
      expect(rows).toEqual([
        { showtime_id: networkId(705), status: 'on_sale', capacity_at_sale: 9 },
        {
          showtime_id: networkId(706),
          status: 'completed',
          capacity_at_sale: 9,
        },
      ]);
    } finally {
      vi.useRealTimers();
      await trx.rollback();
    }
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
      expect(data.endsAtIso).toBe('2040-01-04T13:38:00.000Z');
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
      const endsAtIso = '2040-02-10T18:08:00.000Z'; // 01:08 on February 11 in Vietnam
      expect(updated.body.data.endsAtIso).toBe(endsAtIso);
      await api('post', path)
        .send({ ...input, startsAtIso: '2040-02-11T01:07:00+07:00' })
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
