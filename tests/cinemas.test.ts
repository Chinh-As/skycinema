import { randomUUID } from 'node:crypto';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  cinemaResponseSchema,
  MAX_CINEMA_UNIT_PRICE,
  cinemaRoomResponseSchema,
  cinemaRoomSeatsResponseSchema,
  cinemaRoomsListResponseSchema,
  cinemaShowtimeLayoutResponseSchema,
  cinemasListResponseSchema,
  errorSchema,
} from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';
import { signAccessToken } from '../services/core/src/modules/auth';

const root = '/api/v1/cinemas';
const demoCinemaId = '00000000-0000-4000-8000-000000000401';
const demoRoomId = '00000000-0000-4000-8000-000000000501';
const demoRoomPath = `/${demoCinemaId}/rooms/${demoRoomId}`;
const layoutPath = (showtimeId: string) =>
  `/api/v1/showtimes/${showtimeId}/seat-layout`;

describe('Cinema administration access and documentation', () => {
  it('requires a JWT for administration', async () => {
    const response = await request(createApp()).get(root).expect(401);
    expect(errorSchema.parse(response.body).error.code).toBe('UNAUTHORIZED');
  });

  it.each([undefined, randomUUID()])(
    'rejects missing or invalid credentials (%s)',
    async (token) => {
      const app = createApp();
      const call = request(app)
        .post(root)
        .send({ code: 'X', name: 'Rạp X', address: 'Hà Nội' });
      if (token) call.set('Authorization', `Bearer ${token}`);

      const response = await call.expect(401);
      expect(errorSchema.parse(response.body).error.code).toBe('UNAUTHORIZED');
    },
  );

  it('publishes the management and room-layout contracts', async () => {
    const response = await request(createApp())
      .get('/openapi.json')
      .expect(200);
    expect(response.body.paths[root].post.responses['201']).toBeDefined();
    expect(response.body.paths[root].get.parameters).toContainEqual({
      name: 'pageSize',
      in: 'query',
      required: false,
      schema: { type: 'integer', default: 20, minimum: 1, maximum: 100 },
    });
    expect(
      response.body.paths[`${root}/{cinemaId}/rooms/{roomId}`].patch.responses[
        '409'
      ],
    ).toBeDefined();
    expect(
      response.body.paths[`${root}/{cinemaId}/rooms/{roomId}/seats`].get
        .security,
    ).toEqual([{ cinemasBearer: [] }]);
    const bookingLayout =
      response.body.paths['/api/v1/showtimes/{showtimeId}/seat-layout'].get;
    expect(bookingLayout.security).toBeUndefined();
    expect(bookingLayout.responses['200']).toBeDefined();
    expect(bookingLayout.responses['400']).toBeDefined();
    const paths = response.body.paths;
    expect(paths['/api/v1/showtimes'].get.security).toBeUndefined();
    expect(paths['/api/v1/showtimes'].get.parameters).toEqual(
      expect.arrayContaining(
        ['movieId', 'cinemaId', 'format', 'date', 'fromTime', 'toTime'].map(
          (name) => expect.objectContaining({ name, in: 'query' }),
        ),
      ),
    );
    expect(paths['/api/v1/combos'].get.parameters).toContainEqual(
      expect.objectContaining({ name: 'cinemaId', required: true }),
    );
    for (const operation of [
      paths['/api/v1/admin/showtimes'].post,
      paths['/api/v1/admin/showtimes/{id}'].patch,
    ]) {
      expect(operation.security).toEqual([{ cinemasBearer: [] }]);
      expect(operation.responses['409'].description).toContain(
        'SCHEDULE_CONFLICT',
      );
    }
    expect(paths['/api/v1/admin/showtimes/{id}/prices'].put.security).toEqual([
      { cinemasBearer: [] },
    ]);
    expect(paths['/api/v1/admin/combos'].post.responses['201']).toBeDefined();
  });

  it.each(['demo-showtime-01', 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'])(
    'rejects the noncanonical showtime identifier %s before querying the database',
    async (showtimeId) => {
      const response = await request(createApp())
        .get(layoutPath(showtimeId))
        .expect(400);
      expect(errorSchema.parse(response.body).error.code).toBe(
        'VALIDATION_ERROR',
      );
    },
  );
});

const databaseUrl = process.env.CINEMAS_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('Cinemas API with PostgreSQL', () => {
  const schema = `cinemas_test_${randomUUID().replaceAll('-', '')}`;
  let admin: Knex | undefined;
  let database: Knex;
  let app: ReturnType<typeof createApp>;
  let testToken: string;

  beforeAll(async () => {
    if (!databaseUrl)
      throw new Error('Set CINEMAS_TEST_DATABASE_URL to a test database');
    admin = knex({ client: 'pg', connection: databaseUrl });
    await admin.raw(
      'CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public',
    );
    await admin.raw(
      'CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public',
    );
    await admin.schema.createSchema(schema);
    database = knex({
      client: 'pg',
      connection: databaseUrl,
      searchPath: [schema, 'public'],
      migrations: {
        directory: 'services/core/migrations',
        extension: 'cjs',
        schemaName: schema,
      },
      seeds: { directory: 'services/core/seeds', extension: 'cjs' },
    });
    await database.migrate.latest();
    await database.seed.run({ specific: '002_auth_demo.cjs' });
    await database.seed.run({ specific: '003_movies_demo.cjs' });
    await database.seed.run({ specific: '004_cinemas_demo.cjs' });
    await database.seed.run({ specific: '005_showtimes_reporting_demo.cjs' });
    app = createApp({ database });
    testToken = (
      await signAccessToken({
        userId: '00000000-0000-4000-8000-000000000001',
        role: 'admin',
        cinemaIds: [],
      })
    ).accessToken;
  }, 20_000);

  afterAll(async () => {
    await database?.destroy();
    if (admin) {
      try {
        await admin.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
      } finally {
        await admin.destroy();
      }
    }
  });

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

  const call = (method: 'get' | 'post' | 'patch', path = '') => {
    const client = request(app);
    return client[method](root + path).set(
      'Authorization',
      `Bearer ${testToken}`,
    );
  };
  const cinemaInput = { name: 'Rạp kiểm thử', address: 'Địa chỉ kiểm thử' };

  async function createCinema(code: string) {
    const response = await call('post')
      .send({ ...cinemaInput, code })
      .expect(201);
    return cinemaResponseSchema.parse(response.body).data;
  }

  async function createRoom(cinemaId: string, code: string) {
    const response = await call('post', `/${cinemaId}/rooms`)
      .send({ code, name: 'Phòng kiểm thử' })
      .expect(201);
    return cinemaRoomResponseSchema.parse(response.body).data;
  }

  it('creates, reads and patches a cinema in the normal API', async () => {
    const created = await createCinema('CRUD-CINEMA');
    expect(created.isActive).toBe(true);
    const response = await call('patch', `/${created.id}`)
      .send({ name: '  Rạp đổi tên  ', isActive: false })
      .expect(200);
    const cinema = cinemaResponseSchema.parse(response.body).data;
    expect(cinema).toMatchObject({
      ...cinemaInput,
      name: 'Rạp đổi tên',
      isActive: false,
    });
    expect(cinema.code).toBe(created.code);
    const read = await call('get', `/${created.id}`).expect(200);
    expect(cinemaResponseSchema.parse(read.body).data).toEqual(cinema);
  });

  it('lists cinemas with a stable order and pagination', async () => {
    await createCinema('AAA-PAGE');
    await createCinema('ZZZ-PAGE');
    const response = await call('get', '?page=1&pageSize=1').expect(200);
    const { data, pagination } = cinemasListResponseSchema.parse(response.body);
    expect(data.map((item) => item.code)).toEqual(['AAA-PAGE']);
    expect(pagination).toMatchObject({ page: 1, pageSize: 1 });
    expect(pagination.total).toBeGreaterThanOrEqual(3);
  });

  it('creates, reads, patches and lists rooms belonging to their cinema', async () => {
    const cinema = await createCinema('ROOM-CRUD');
    const room = await createRoom(cinema.id, 'TWO');
    await createRoom(cinema.id, 'ONE');
    const path = `/${cinema.id}/rooms`;
    const updated = await call('patch', `${path}/${room.id}`)
      .send({ name: 'Phòng sửa', isActive: false })
      .expect(200);
    const revised = cinemaRoomResponseSchema.parse(updated.body).data;
    expect(revised).toMatchObject({
      id: room.id,
      cinemaId: cinema.id,
      name: 'Phòng sửa',
      isActive: false,
    });
    const detail = await call('get', `${path}/${room.id}`).expect(200);
    expect(cinemaRoomResponseSchema.parse(detail.body).data).toEqual(revised);
    const list = await call('get', `${path}?page=2&pageSize=1`).expect(200);
    const page = cinemaRoomsListResponseSchema.parse(list.body);
    expect(page.data).toEqual([revised]);
    expect(page.pagination).toEqual({ page: 2, pageSize: 1, total: 2 });
  });

  it('reads the ordered physical layout and counts a couple as two seats', async () => {
    const response = await call('get', `${demoRoomPath}/seats`).expect(200);
    const { data } = cinemaRoomSeatsResponseSchema.parse(response.body);
    expect(data).toMatchObject({
      cinemaId: demoCinemaId,
      roomId: demoRoomId,
      rows: ['A', 'B', 'C'],
      capacity: 10,
    });
    expect(data.seats.map((seat) => seat.code)).toEqual([
      'A1',
      'A2',
      'A3',
      'B1',
      'B2',
      'B3',
      'C1-C2',
      'C3-C4',
    ]);
    expect(data.seats[0]).toMatchObject({ type: 'standard', seatCount: 1 });
    expect(data.seats[3]).toMatchObject({ type: 'vip', seatCount: 1 });
    expect(data.seats[6]).toMatchObject({
      type: 'couple',
      seatCount: 2,
      pairId: data.seats[6].id,
    });
  });

  it('returns an empty layout for a room without seats', async () => {
    const room = await createRoom(demoCinemaId, 'EMPTY-ROOM');
    const response = await call(
      'get',
      `/${demoCinemaId}/rooms/${room.id}/seats`,
    ).expect(200);
    expect(
      cinemaRoomSeatsResponseSchema.parse(response.body).data,
    ).toMatchObject({ capacity: 0, rows: [], seats: [] });
  });

  it.each([
    { method: 'post', path: '', body: { ...cinemaInput, code: 'bad code' } },
    {
      method: 'post',
      path: '',
      body: { ...cinemaInput, code: 'GOOD', address: '  ' },
    },
    { method: 'patch', path: `/${demoCinemaId}`, body: {} },
    {
      method: 'post',
      path: `/${demoCinemaId}/rooms`,
      body: { code: 'BAD-ROOM', name: 'Phòng', isActive: 'true' },
    },
    { method: 'patch', path: demoRoomPath, body: { cinemaId: demoCinemaId } },
    { method: 'get', path: '/not-a-uuid', body: undefined },
    { method: 'get', path: '?page=0', body: undefined },
    { method: 'get', path: '?pageSize=101', body: undefined },
    { method: 'get', path: '?page=1&page=2', body: undefined },
  ] as const)(
    'rejects invalid $method $path input with the standard error',
    async ({ method, path, body }) => {
      const transport = call(method, path);
      if (body !== undefined) transport.send(body);
      const response = await transport.expect(400);
      const parsed = errorSchema.parse(response.body);
      expect(parsed.error.code).toBe('VALIDATION_ERROR');
      expect(parsed.requestId).toBe(response.headers['x-request-id']);
    },
  );

  it.each([
    ['get', ''],
    ['patch', ''],
    ['get', '/rooms'],
    ['post', '/rooms'],
  ] as const)('reports a missing cinema for %s %s', async (method, suffix) => {
    const transport = call(method, `/${randomUUID()}${suffix}`);
    if (method !== 'get')
      transport.send({ code: 'MISSING', name: 'Rạp hoặc phòng' });
    const response = await transport.expect(404);
    expect(errorSchema.parse(response.body).error.code).toBe(
      'CINEMA_NOT_FOUND',
    );
  });

  it('scopes room details, changes and layout to the parent cinema', async () => {
    const other = await createCinema('OTHER-CINEMA');
    const wrongParent = `/${other.id}/rooms/${demoRoomId}`;
    const missingRoom = `/${demoCinemaId}/rooms/${randomUUID()}`;
    for (const path of [wrongParent, missingRoom]) {
      const details = await call('get', path).expect(404);
      const update = await call('patch', path)
        .send({ name: 'Không được sửa' })
        .expect(404);
      const layout = await call('get', `${path}/seats`).expect(404);
      for (const response of [details, update, layout]) {
        expect(errorSchema.parse(response.body).error.code).toBe(
          'ROOM_NOT_FOUND',
        );
      }
    }
  });

  it('enforces code uniqueness in PostgreSQL on create and update', async () => {
    const cinema = await createCinema('UNIQUE-CINEMA');
    const another = await createCinema('UNIQUE-OTHER');
    const duplicateCinema = await call('post')
      .send({ ...cinemaInput, code: cinema.code })
      .expect(409);
    const duplicatePatch = await call('patch', `/${another.id}`)
      .send({ code: cinema.code })
      .expect(409);
    await createRoom(cinema.id, 'SHARED');
    const room = await createRoom(cinema.id, 'EDIT-ME');
    await createRoom(another.id, 'SHARED');
    const duplicateRoom = await call('post', `/${cinema.id}/rooms`)
      .send({ code: 'SHARED', name: 'Phòng khác' })
      .expect(409);
    const duplicateRoomPatch = await call(
      'patch',
      `/${cinema.id}/rooms/${room.id}`,
    )
      .send({ code: 'SHARED' })
      .expect(409);
    for (const response of [
      duplicateCinema,
      duplicatePatch,
      duplicateRoom,
      duplicateRoomPatch,
    ]) {
      expect(errorSchema.parse(response.body).error.code).toBe(
        'DUPLICATE_CODE',
      );
    }
  });

  it('repeats the seed without replacing edited data or changing seat IDs', async () => {
    const before = await call('get', `${demoRoomPath}/seats`).expect(200);
    await call('patch', demoRoomPath)
      .send({ name: 'Tên giữ sau khi seed' })
      .expect(200);
    await database.seed.run({ specific: '004_cinemas_demo.cjs' });
    const after = await call('get', `${demoRoomPath}/seats`).expect(200);
    const detail = await call('get', demoRoomPath).expect(200);
    expect(after.body).toEqual(before.body);
    expect(cinemaRoomResponseSchema.parse(detail.body).data.name).toBe(
      'Tên giữ sau khi seed',
    );
  });

  it('preserves edited movies and their genre assignments when the demo seed reruns', async () => {
    const movieId = '00000000-0000-4000-8000-000000000312';
    const genreId = '00000000-0000-4000-8000-000000000203';
    await database('movies').where({ id: movieId }).update({
      title: 'Tên phim do quản trị viên sửa',
      release_date: '2026-01-10',
      status: 'draft',
    });
    await database('movie_genres').where({ movie_id: movieId }).del();
    await database('movie_genres').insert({
      movie_id: movieId,
      genre_id: genreId,
    });

    await database.seed.run({ specific: '003_movies_demo.cjs' });

    const movie = await database('movies')
      .where({ id: movieId })
      .first(
        'title',
        'status',
        database.raw('release_date::text AS release_date'),
      );
    expect(movie).toEqual({
      title: 'Tên phim do quản trị viên sửa',
      release_date: '2026-01-10',
      status: 'draft',
    });
    const links = await database('movie_genres')
      .where({ movie_id: movieId })
      .pluck('genre_id');
    expect(links).toEqual([genreId]);
  });

  describe('showtime data for reporting', () => {
    const seededShowtime = '00000000-0000-4000-8000-000000000701';
    const movieId = '00000000-0000-4000-8000-000000000301';
    const slot = {
      movie_id: movieId,
      room_id: demoRoomId,
      starts_at: '2026-12-10T10:00:00+07:00',
      ends_at: '2026-12-10T12:00:00+07:00',
      format: '2D',
    };

    it('joins each seeded showtime to its cinema, room, movie and capacity', async () => {
      const showtimes = await database('cinema_report_showtimes')
        .where({ cinema_id: demoCinemaId, status: 'completed' })
        .orderBy('starts_at');
      expect(showtimes).toHaveLength(3);
      expect(showtimes[0]).toMatchObject({
        showtime_id: seededShowtime,
        movie_id: movieId,
        movie_title: 'Mùa Hoa Đá',
        cinema_id: demoCinemaId,
        cinema_code: 'DEMO-CINEMA',
        room_id: demoRoomId,
        room_code: 'ROOM-01',
        starts_at: new Date('2026-12-05T14:00:00+07:00'),
        status: 'completed',
        capacity_at_sale: 10,
      });
      await database.seed.run({ specific: '005_showtimes_reporting_demo.cjs' });
      expect(
        await database('cinema_report_showtimes')
          .where({ cinema_id: demoCinemaId, status: 'completed' })
          .orderBy('starts_at'),
      ).toEqual(showtimes);
    });

    it('captures the seat count when opening sales, including both places of a couple', async () => {
      const room = await createRoom(demoCinemaId, 'REPORT-SNAPSHOT');
      await database('seats').insert([
        {
          room_id: room.id,
          code: 'A1',
          row_label: 'A',
          column_number: 1,
          seat_type: 'standard',
        },
        {
          room_id: room.id,
          code: 'B1-B2',
          row_label: 'B',
          column_number: 1,
          seat_type: 'couple',
        },
      ]);
      const [draft] = await database('showtimes')
        .insert({ ...slot, room_id: room.id, capacity_at_sale: 500 })
        .returning(['id', 'capacity_at_sale']);
      expect(draft.capacity_at_sale).toBeNull();

      await database('showtimes')
        .where({ id: draft.id })
        .update({ status: 'on_sale', capacity_at_sale: 500 });
      await database('seats').insert({
        room_id: room.id,
        code: 'A2',
        row_label: 'A',
        column_number: 2,
        seat_type: 'vip',
      });

      const historical = await database('cinema_report_showtimes')
        .where({ showtime_id: draft.id })
        .first();
      expect(historical.capacity_at_sale).toBe(3);

      const [later] = await database('showtimes')
        .insert({
          ...slot,
          room_id: room.id,
          starts_at: slot.ends_at,
          ends_at: '2026-12-10T14:00:00+07:00',
          status: 'on_sale',
        })
        .returning('capacity_at_sale');
      expect(later.capacity_at_sale).toBe(4);
    });

    it('preserves capacity and showtime identity after opening sales', async () => {
      await expect(
        database('showtimes')
          .where({ id: seededShowtime })
          .update({ capacity_at_sale: 100 }),
      ).rejects.toMatchObject({
        code: '23514',
        constraint: 'showtimes_frozen_at_sale',
      });
      await expect(
        database('showtimes')
          .where({ id: seededShowtime })
          .update({ movie_id: randomUUID() }),
      ).rejects.toMatchObject({
        code: '23514',
        constraint: 'showtimes_frozen_at_sale',
      });
    });

    it('requires a real film and room', async () => {
      await expect(
        database('showtimes').insert({ ...slot, movie_id: randomUUID() }),
      ).rejects.toMatchObject({ code: '23503' });
      await expect(
        database('showtimes').insert({ ...slot, room_id: randomUUID() }),
      ).rejects.toMatchObject({ code: '23503' });
    });

    it('rejects opening sales without sellable seats or an active room', async () => {
      const room = await createRoom(demoCinemaId, 'REPORT-EMPTY');
      const showtime = { ...slot, room_id: room.id, status: 'on_sale' };
      await expect(
        database('showtimes').insert(showtime),
      ).rejects.toMatchObject({
        code: '23514',
        constraint: 'showtimes_status_capacity',
      });

      await database('rooms')
        .where({ id: room.id })
        .update({ is_active: false });
      await expect(
        database('showtimes').insert(showtime),
      ).rejects.toMatchObject({
        code: '23514',
        constraint: 'showtimes_active_room',
      });
    });

    it('prevents overlapping room schedules and reuses the time of a cancelled one', async () => {
      const [first] = await database('showtimes').insert(slot).returning('id');
      const overlapping = { ...slot, starts_at: '2026-12-10T11:00:00+07:00' };
      await expect(
        database('showtimes').insert(overlapping),
      ).rejects.toMatchObject({
        code: '23P01',
        constraint: 'showtimes_room_schedule',
      });

      await database('showtimes')
        .where({ id: first.id })
        .update({ status: 'cancelled' });
      await expect(
        database('showtimes').insert(overlapping).returning('status'),
      ).resolves.toEqual([{ status: 'draft' }]);
    });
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
        await assignment.clone().update({ cinema_id: randomUUID() });
        await api('post', path).send(input).expect(404);
        await api('get', root)
          .expect(200)
          .expect((r) => expect(r.body.data).toEqual([]));
      } finally {
        await user.update({ status: 'active', role: 'manager' });
        await assignment.update({ cinema_id: demoCinemaId });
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

  describe('canonical showtime seat layout for bookings', () => {
    const seededShowtime = '00000000-0000-4000-8000-000000000704';
    const movieId = '00000000-0000-4000-8000-000000000301';

    beforeAll(async () => {
      await database.seed.run({ specific: '006_showtimes_booking_demo.cjs' });
    });

    async function getLayout() {
      const response = await request(app)
        .get(layoutPath(seededShowtime))
        .expect(200);
      return cinemaShowtimeLayoutResponseSchema.parse(response.body).data;
    }

    async function expectNoLayout(showtimeId: string) {
      const response = await request(app)
        .get(layoutPath(showtimeId))
        .expect(404);
      expect(errorSchema.parse(response.body).error.code).toBe(
        'SHOWTIME_NOT_FOUND',
      );
    }

    it('returns the booking payload without an admin token, using the physical seat UUIDs', async () => {
      const data = await getLayout();
      expect(data).toMatchObject({
        showtimeId: seededShowtime,
        movieId,
        movieTitle: 'Mùa Hoa Đá',
        cinemaId: demoCinemaId,
        formatLabel: '2D',
        rows: ['A', 'B', 'C'],
      });
      expect(Date.parse(data.startsAtIso)).toBeGreaterThan(Date.now());

      const { data: room } = cinemaRoomSeatsResponseSchema.parse(
        (await call('get', `${demoRoomPath}/seats`).expect(200)).body,
      );
      expect(data.seats).toMatchObject(room.seats);
      const couple = room.seats.find((seat) => seat.type === 'couple');
      expect(couple).toBeDefined();
      expect(data.seats.find((seat) => seat.id === couple?.id)).toMatchObject({
        pairId: couple?.id,
        seatCount: 2,
        priceVnd: 210_000,
      });
    });

    it('prices only active combos at the booked cinema and snapshots the price', async () => {
      const guest = request.agent(app);
      const { seats } = await getLayout();
      const held = await guest
        .post('/api/v1/showtimes/' + seededShowtime + '/holds')
        .send({ seatIds: [seats[0].id] })
        .expect(201);
      const other = await createCinema('OTHER-COMBO');
      const [foreign, disabled, local] = await database('combos')
        .insert(
          [other.id, demoCinemaId, demoCinemaId].map((cinema_id, i) => ({
            cinema_id,
            code: 'ORDER-' + i,
            name: 'Combo ' + i,
            price_vnd: 60000,
            is_active: i !== 1,
          })),
        )
        .returning('id');
      function order(comboId: string, quantity = 1) {
        return guest.post('/api/v1/bookings').send({
          holdId: held.body.data.holdId,
          customerName: 'Nguyễn An',
          customerEmail: 'an@example.com',
          customerPhone: '0901234567',
          combos: [
            { comboId, quantity },
            { comboId, quantity: 1 },
          ],
        });
      }
      for (const id of ['combo-solo', foreign.id, disabled.id, randomUUID()])
        await order(id).expect(400);
      await order(local.id, 10).expect(400);
      await database('combos')
        .where({ id: local.id })
        .update({ price_vnd: 65000 });
      const created = await order(local.id).expect(201);
      expect(created.body.data).toMatchObject({
        totalVnd: seats[0].priceVnd + 130000,
        combos: [{ quantity: 2, unitPriceVnd: 65000 }],
      });
      await database('combos')
        .where({ id: local.id })
        .update({ price_vnd: 90000 });
      const saved = await guest
        .get('/api/v1/bookings/' + created.body.data.id)
        .expect(200);
      expect(saved.body.data.combosSubtotalVnd).toBe(130000);
    });

    it('preserves edited showtime prices on repeated seed runs', async () => {
      const price = { showtime_id: seededShowtime, seat_type: 'vip' };
      await database('price_rules').where(price).update({ price_vnd: 97_000 });
      await database.seed.run({ specific: '006_showtimes_booking_demo.cjs' });
      const data = await getLayout();
      expect(data.seats.find((seat) => seat.type === 'vip')?.priceVnd).toBe(
        97_000,
      );
    });

    it('keeps completed, past and unknown showtimes out of the booking feed', async () => {
      const [pastShowtime] = await database('showtimes')
        .insert({
          room_id: demoRoomId,
          movie_id: movieId,
          format: '2D',
          status: 'on_sale',
          starts_at: '2026-11-05T10:00:00+07:00',
          ends_at: '2026-11-05T12:00:00+07:00',
        })
        .returning('id');
      const prices = await database('price_rules')
        .where({ showtime_id: seededShowtime })
        .select('seat_type', 'price_vnd');
      await database('price_rules').insert(
        prices.map((price) => ({ ...price, showtime_id: pastShowtime.id })),
      );
      await expectNoLayout('00000000-0000-4000-8000-000000000701');
      await expectNoLayout(pastShowtime.id);
      await expectNoLayout(randomUUID());
    });

    it('hides an inactive cinema and shows the layout when it reopens', async () => {
      const cinema = database('cinemas').where({ id: demoCinemaId });
      await cinema.clone().update({ is_active: false });
      try {
        await expectNoLayout(seededShowtime);
      } finally {
        await cinema.update({ is_active: true });
      }
      await getLayout();
    });

    it('requires configured prices for all offered seat types', async () => {
      await database('price_rules')
        .where({ showtime_id: seededShowtime, seat_type: 'couple' })
        .del();
      await expectNoLayout(seededShowtime);
    });
  });

  const networkSeed = '008_cinema_network.cjs';
  const networkId = (n: number) =>
    '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

  it('rejects a reused cinema UUID before adding combos or screenings', async () => {
    const trx = await database.transaction();
    try {
      await trx('cinemas').insert({
        id: networkId(402),
        code: 'DEMO-THU-DUC',
        name: 'Other cinema',
        address: 'Test',
      });
      await expect(trx.seed.run({ specific: networkSeed })).rejects.toThrow(
        /Cinema seed conflict.*SKY-DN/,
      );
      expect(
        await trx('combos').where({ cinema_id: networkId(402) }),
      ).toHaveLength(0);
      expect(
        await trx('rooms').where({ cinema_id: networkId(402) }),
      ).toHaveLength(0);
    } finally {
      await trx.rollback();
    }
  });

  it('rolls back the network seed when a room belongs to a different cinema', async () => {
    const trx = await database.transaction();
    try {
      await trx('rooms').insert({
        id: networkId(504),
        cinema_id: demoCinemaId,
        code: 'OTHER-504',
        name: 'Other room',
      });
      await expect(trx.seed.run({ specific: networkSeed })).rejects.toThrow(
        /Room seed conflict.*SKY-HN/,
      );
      expect(
        await trx('cinemas').whereIn('id', [networkId(402), networkId(403)]),
      ).toHaveLength(0);
      expect(
        await trx('showtimes').whereIn('room_id', [
          networkId(502),
          networkId(504),
        ]),
      ).toHaveLength(0);
    } finally {
      await trx.rollback();
    }
  });

  it('seeds three upcoming days across two additional cinemas without replacing edited prices', async () => {
    const run = () => database.seed.run({ specific: networkSeed });
    const rooms = database('rooms')
      .whereIn('cinema_id', [
        '00000000-0000-4000-8000-000000000402',
        '00000000-0000-4000-8000-000000000403',
      ])
      .select('id');
    const schedule = database('showtimes')
      .whereIn('room_id', rooms)
      .orderBy('id');
    await run();
    const first = await schedule.clone();
    expect(first).toHaveLength(24);
    for (const [cinema, code, roomIds, solo, duo] of [
      [402, 'SKY-DN', [502, 503], 60000, 90000],
      [403, 'SKY-HN', [504, 505], 65000, 95000],
    ] as const) {
      const cinema_id = networkId(cinema);
      expect(
        await database('cinemas').where({ id: cinema_id }).first('code'),
      ).toEqual({ code });
      expect(
        await database('rooms').where({ cinema_id }).orderBy('id').pluck('id'),
      ).toEqual(roomIds.map(networkId));
      expect(
        await database('combos')
          .where({ cinema_id })
          .orderBy('code')
          .select('code', 'price_vnd'),
      ).toEqual([
        { code: 'DUO', price_vnd: duo },
        { code: 'SOLO', price_vnd: solo },
      ]);
      for (const room of roomIds)
        expect(first.filter((s) => s.room_id === networkId(room))).toHaveLength(
          6,
        );
    }
    expect(new Set(first.map((s) => s.room_id)).size).toBe(4);
    expect(new Set(first.map((s) => s.format)).size).toBe(3);
    expect(
      first.every((s) => s.capacity_at_sale === 48 && s.starts_at > new Date()),
    ).toBe(true);
    const price = database('price_rules').where({
      showtime_id: first[0].id,
      seat_type: 'vip',
    });
    await price.clone().update({ price_vnd: 123000 });
    await run();
    expect(await schedule.clone()).toEqual(first);
    expect((await price.first()).price_vnd).toBe(123000);
    const result = await request(app).get(layoutPath(first[0].id)).expect(200);
    expect(result.body.data.seats).toHaveLength(44);
    expect(result.body.data.seats[4]).toMatchObject({ code: 'A5', col: 6 });
  });

  it('keeps each screening, price sheet and combo at the right cinema across full seed runs', async () => {
    const trx = await database.transaction();
    try {
      const [files] = await trx.seed.run();
      // The movie seed is supplied by the movies PR and runs after the cinema network.
      const shared = files.some((file) =>
        file.endsWith('009_shared_showtimes_demo.cjs'),
      );
      const tomorrow = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(Date.now() + 86400000);
      const start = new Date(tomorrow + 'T00:00:00+07:00');
      const schedule = () =>
        trx('showtimes as s')
          .join('rooms as r', 'r.id', 's.room_id')
          .whereIn('r.id', [502, 503, 504, 505].map(networkId))
          .where('s.starts_at', '>=', start)
          .where('s.starts_at', '<', new Date(start.getTime() + 86400000))
          .orderBy(['r.id', 's.starts_at'])
          .select(
            's.id',
            's.room_id',
            'r.cinema_id',
            trx.raw(
              "to_char(s.starts_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') as slot",
            ),
          );
      const rows = await schedule();
      for (const room of [502, 503, 504, 505]) {
        const screenings = rows.filter(
          (row) => row.room_id === networkId(room),
        );
        expect(screenings.map((row) => row.slot)).toEqual(
          shared
            ? ['08:00', '10:00', '14:00', '17:15', '19:30', '22:15']
            : ['10:00', '19:30'],
        );
        expect(
          screenings.every(
            (row) => row.cinema_id === networkId(room < 504 ? 402 : 403),
          ),
        ).toBe(true);
      }
      const prices = await trx('price_rules').whereIn(
        'showtime_id',
        rows.map((row) => row.id),
      );
      expect(prices).toHaveLength(rows.length * 3);
      const combos = () =>
        trx('combos')
          .whereIn('cinema_id', [networkId(402), networkId(403)])
          .orderBy('id')
          .select('id', 'cinema_id', 'code', 'price_vnd');
      const solo = { cinema_id: networkId(402), code: 'SOLO' };
      await trx('combos').where(solo).update({ price_vnd: 62000 });
      const before = await combos();
      expect(before).toHaveLength(4);
      await trx.seed.run();
      expect(await schedule()).toEqual(rows);
      expect(await combos()).toEqual(before);
    } finally {
      await trx.rollback();
    }
  });

  it('books a seat and local combo from the filtered IMAX schedule', async () => {
    await database.seed.run({ specific: networkSeed });
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(Date.now() + 86400000);
    const guest = request.agent(app);
    const shows = await guest
      .get('/api/v1/showtimes')
      .query({
        date,
        format: 'IMAX',
        fromTime: '19:30',
        toTime: '20:00',
      })
      .expect(200);
    expect(shows.body.data.length).toBeGreaterThan(0);
    const [show] = shows.body.data;
    const haiChau = networkId(402);
    const cauGiay = networkId(403);
    const { cinemaId } = show;
    expect([haiChau, cauGiay]).toContain(cinemaId);
    const soloPrice = cinemaId === haiChau ? 60000 : 65000;
    expect(new Date(show.startsAtIso)).toEqual(
      new Date(date + 'T19:30:00+07:00'),
    );
    const layout = await guest.get(layoutPath(show.id)).expect(200);
    expect(layout.body.data.cinemaId).toBe(cinemaId);
    expect(layout.body.data.seats).toHaveLength(44);
    const seat = layout.body.data.seats[0];
    expect(seat).toMatchObject({ code: 'A1', priceVnd: 110000 });
    const seats = await guest
      .get('/api/v1/showtimes/' + show.id + '/seats')
      .expect(200);
    expect(seats.body.data.seats).toContainEqual(
      expect.objectContaining({ id: seat.id, priceVnd: 110000 }),
    );
    const feed = await guest
      .get('/api/v1/combos')
      .query({ cinemaId })
      .expect(200);
    expect(feed.body.data).toHaveLength(2);
    const solo = feed.body.data.find(
      (item: { code: string }) => item.code === 'SOLO',
    );
    expect(solo).toMatchObject({ cinemaId, priceVnd: soloPrice });
    const held = await guest
      .post('/api/v1/showtimes/' + show.id + '/holds')
      .send({ seatIds: [seat.id] })
      .expect(201);
    const foreign = await database('combos')
      .where({
        cinema_id: cinemaId === haiChau ? cauGiay : haiChau,
        code: 'SOLO',
      })
      .first('id');
    const order = (comboId: string) =>
      guest.post('/api/v1/bookings').send({
        holdId: held.body.data.holdId,
        customerName: 'Nguyễn An',
        customerEmail: 'an@example.com',
        customerPhone: '0901234567',
        combos: [{ comboId, quantity: 1 }],
      });
    await order(foreign.id).expect(400);
    const booking = await order(solo.id).expect(201);
    expect(booking.body.data).toMatchObject({
      totalVnd: 110000 + soloPrice,
      combosSubtotalVnd: soloPrice,
    });
  });
});
