import { randomUUID } from 'node:crypto';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scheduleListSchema } from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';

const databaseUrl = process.env.MOVIES_TEST_DATABASE_URL;
const runPgTests = Boolean(databaseUrl) || process.env.REQUIRE_PG_TESTS === '1';
const demoId = (suffix: number) =>
  `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
const demoRoomId = demoId(501);
const networkRoomId = demoId(502);
const otherRoomId = demoId(504);

describe.skipIf(!runPgTests)('Shared showtimes demo seed', () => {
  const schema = `showtimes_seed_test_${randomUUID().replaceAll('-', '')}`;
  let admin: Knex | undefined;
  let database: Knex;
  let app: ReturnType<typeof createApp>;

  const seed = () =>
    database.seed.run({ specific: '009_shared_showtimes_demo.cjs' });

  async function addRoom(cinemaId: string, code: string, roomId: string) {
    await database('cinemas').insert({
      id: cinemaId,
      code,
      name: `Rạp ${code}`,
      address: 'Địa chỉ kiểm thử',
    });
    await database('rooms').insert({
      id: roomId,
      cinema_id: cinemaId,
      code: 'ROOM-01',
      name: 'Phòng 01',
    });
    await database('seats').insert({
      room_id: roomId,
      code: 'A1',
      row_label: 'A',
      column_number: 1,
      seat_type: 'standard',
    });
  }

  beforeAll(async () => {
    if (!databaseUrl)
      throw new Error('Set MOVIES_TEST_DATABASE_URL to a test database');
    admin = knex({ client: 'pg', connection: databaseUrl });
    for (const extension of ['unaccent', 'pg_trgm']) {
      await admin.raw('CREATE EXTENSION IF NOT EXISTS ?? WITH SCHEMA public', [
        extension,
      ]);
    }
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
    await addRoom(demoId(402), 'SKY-DN', networkRoomId);
    await addRoom(demoId(403), 'OTHER-CINEMA', otherRoomId);
    await seed();
    app = createApp({ database });
  }, 30_000);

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

  it.each(['2D', '3D', 'IMAX'])(
    'offers bookable %s showtimes',
    async (format) => {
      const response = await request(app)
        .get('/api/v1/showtimes')
        .query({ format })
        .expect(200);
      const { data } = scheduleListSchema.parse(response.body);
      expect(data.length).toBeGreaterThan(0);
      expect(data.every((showtime) => showtime.minPriceVnd !== null)).toBe(
        true,
      );
    },
  );

  it('adds showtimes only to rooms of the expected cinema', async () => {
    const roomIds = await database('showtimes')
      .distinct('room_id')
      .orderBy('room_id')
      .pluck('room_id');
    expect(roomIds).toEqual([demoRoomId, networkRoomId]);
    expect(await database('cinemas')).toHaveLength(3);
    expect(await database('rooms')).toHaveLength(3);
  });

  it('opens the seat map of the seeded room', async () => {
    const showtime = await database('showtimes')
      .where({ room_id: demoRoomId })
      .orderBy('starts_at', 'desc')
      .first('id');
    const seatCodes = await database('seats')
      .where({ room_id: demoRoomId })
      .pluck('code');
    const response = await request(app)
      .get(`/api/v1/showtimes/${showtime.id}/seats`)
      .expect(200);
    expect(
      response.body.data.seats
        .map((seat: { code: string }) => seat.code)
        .sort(),
    ).toEqual(seatCodes.sort());
  });

  it('leaves the cinema network hours free', async () => {
    const movie = await database('movies')
      .orderBy('duration_minutes', 'desc')
      .first('id', 'duration_minutes');
    const tomorrow = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(Date.now() + 24 * 60 * 60_000);
    const rows = ['10:00', '19:30'].map((time) => {
      const startsAt = new Date(`${tomorrow}T${time}:00+07:00`);
      return {
        id: randomUUID(),
        room_id: networkRoomId,
        movie_id: movie.id,
        format: '2D',
        status: 'draft',
        starts_at: startsAt,
        ends_at: new Date(startsAt.getTime() + movie.duration_minutes * 60_000),
      };
    });
    await expect(
      database('showtimes').insert(rows).returning('id'),
    ).resolves.toHaveLength(2);
  });

  it('keeps showtimes, rooms and edited prices when seeding again', async () => {
    const showtimes = () =>
      database('showtimes').orderBy('id').select('id', 'room_id', 'movie_id');
    const before = await showtimes();
    const edited = { showtime_id: before[0].id, seat_type: 'standard' };
    await database('price_rules').where(edited).update({ price_vnd: 88_000 });
    await seed();
    expect(await showtimes()).toEqual(before);
    expect(await database('price_rules').where(edited).first()).toMatchObject({
      price_vnd: 88_000,
    });
  });
});
