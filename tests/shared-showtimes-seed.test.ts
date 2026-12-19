import { randomUUID } from 'node:crypto';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scheduleListSchema } from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';

const databaseUrl = process.env.MOVIES_TEST_DATABASE_URL;
const runPgTests = Boolean(databaseUrl) || process.env.REQUIRE_PG_TESTS === '1';
const cinemaId = '00000000-0000-4000-8000-000000000402';
const imaxRoomId = '00000000-0000-4000-8000-000000000503';

describe.skipIf(!runPgTests)('Shared showtimes demo seed', () => {
  const schema = `showtimes_seed_test_${randomUUID().replaceAll('-', '')}`;
  let admin: Knex | undefined;
  let database: Knex;
  let app: ReturnType<typeof createApp>;

  const seed = () =>
    database.seed.run({ specific: '008_shared_showtimes_demo.cjs' });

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

  it('opens the seat map of a seeded showtime', async () => {
    const showtime = await database('showtimes')
      .where({ room_id: imaxRoomId })
      .orderBy('starts_at', 'desc')
      .first('id');
    const response = await request(app)
      .get(`/api/v1/showtimes/${showtime.id}/seats`)
      .expect(200);
    expect(response.body.data.seats).toHaveLength(44);
  });

  it('keeps existing rows and edited data when seeding again', async () => {
    const ids = () => database('showtimes').orderBy('id').pluck('id');
    const before = await ids();
    await database('cinemas')
      .where({ id: cinemaId })
      .update({ name: 'Tên đã sửa' });
    await seed();
    expect(await ids()).toEqual(expect.arrayContaining(before));
    expect(new Set(await ids()).size).toBe((await ids()).length);
    expect(
      await database('cinemas').where({ id: cinemaId }).first('name'),
    ).toEqual({ name: 'Tên đã sửa' });
  });
});
