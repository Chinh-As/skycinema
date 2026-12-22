import { randomUUID } from 'node:crypto';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import {
  cinemaResponseSchema,
  cinemaRoomResponseSchema,
} from '@skycinema/contracts';
import { createApp } from '../../services/core/src/app';
import { signAccessToken } from '../../services/core/src/modules/auth';

export const root = '/api/v1/cinemas';
export const demoCinemaId = '00000000-0000-4000-8000-000000000401';
export const demoRoomId = '00000000-0000-4000-8000-000000000501';
export const demoRoomPath = `/${demoCinemaId}/rooms/${demoRoomId}`;
export const layoutPath = (showtimeId: string) =>
  `/api/v1/showtimes/${showtimeId}/seat-layout`;
export const databaseUrl = process.env.CINEMAS_TEST_DATABASE_URL;

export const cinemaInput = {
  name: 'Rạp kiểm thử',
  address: 'Địa chỉ kiểm thử',
};

export async function setupCinemasTestEnv() {
  if (!databaseUrl) {
    throw new Error('Set CINEMAS_TEST_DATABASE_URL to a test database');
  }
  const schema = `cinemas_test_${randomUUID().replaceAll('-', '')}`;
  const admin = knex({ client: 'pg', connection: databaseUrl });
  await admin.raw('CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public');
  await admin.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public');
  await admin.schema.createSchema(schema);
  const database: Knex = knex({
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
  await database.seed.run({ specific: '009_auth_cinema_assignments.cjs' });
  const app = createApp({ database });
  const testToken = (
    await signAccessToken({
      userId: '00000000-0000-4000-8000-000000000001',
      role: 'admin',
      cinemaIds: [],
    })
  ).accessToken;

  const call = (method: 'get' | 'post' | 'patch', urlPath = '') => {
    const client = request(app);
    return client[method](root + urlPath).set(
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

  async function teardown() {
    await database.destroy();
    try {
      await admin.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
    } finally {
      await admin.destroy();
    }
  }

  return { database, app, testToken, call, createCinema, createRoom, teardown };
}
