import { randomUUID } from 'node:crypto';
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
import { createApp } from '../../services/core/src/app';
import {
  cinemaInput,
  databaseUrl,
  demoCinemaId,
  demoRoomId,
  demoRoomPath,
  layoutPath,
  root,
  setupCinemasTestEnv,
} from './cinemas-test-env';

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

describe.skipIf(!databaseUrl)('Cinemas CRUD & layouts with PostgreSQL', () => {
  let env: Awaited<ReturnType<typeof setupCinemasTestEnv>>;
  let database: typeof env.database;
  let call: typeof env.call;
  let createCinema: typeof env.createCinema;
  let createRoom: typeof env.createRoom;

  beforeAll(async () => {
    env = await setupCinemasTestEnv();
    ({ database, call, createCinema, createRoom } = env);
  }, 20_000);

  afterAll(async () => {
    await env?.teardown();
  });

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
});
