import { randomUUID } from 'node:crypto';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  cinemaResponseSchema,
  cinemaRoomResponseSchema,
  cinemaRoomSeatsResponseSchema,
  cinemaRoomsListResponseSchema,
  cinemasListResponseSchema,
  errorSchema,
} from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';
import { createCinemasDevAccess } from '../services/core/src/modules/cinemas/cinemas-access';

const root = '/api/v1/cinemas';
const demoCinemaId = '00000000-0000-4000-8000-000000000401';
const demoRoomId = '00000000-0000-4000-8000-000000000501';
const demoRoomPath = `/${demoCinemaId}/rooms/${demoRoomId}`;
const testToken = randomUUID();

describe('Cinema administration access and documentation', () => {
  it('leaves management disabled without an authorizer', async () => {
    const response = await request(createApp()).get(root).expect(503);
    expect(errorSchema.parse(response.body).error.code).toBe(
      'CINEMAS_ACCESS_UNAVAILABLE',
    );
  });

  it.each([undefined, randomUUID()])(
    'rejects missing or invalid credentials (%s)',
    async (token) => {
      const app = createApp({
        authorizeCinemas: createCinemasDevAccess(testToken),
      });
      const call = request(app)
        .post(root)
        .send({ code: 'X', name: 'Rạp X', address: 'Hà Nội' });
      if (token) call.set('Authorization', `Bearer ${token}`);

      const response = await call
        .expect('WWW-Authenticate', 'Bearer')
        .expect(401);
      expect(errorSchema.parse(response.body).error.code).toBe(
        'UNAUTHENTICATED',
      );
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
  });
});

const databaseUrl = process.env.CINEMAS_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('Cinemas API with PostgreSQL', () => {
  const schema = `cinemas_test_${randomUUID().replaceAll('-', '')}`;
  let admin: Knex | undefined;
  let database: Knex;
  let app: ReturnType<typeof createApp>;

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
    await database.seed.run({ specific: '003_movies_demo.cjs' });
    await database.seed.run({ specific: '004_cinemas_demo.cjs' });
    await database.seed.run({ specific: '005_showtimes_reporting_demo.cjs' });
    app = createApp({
      database,
      authorizeCinemas: createCinemasDevAccess(testToken),
    });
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
        .where('cinema_id', demoCinemaId)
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
          .where('cinema_id', demoCinemaId)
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
});
