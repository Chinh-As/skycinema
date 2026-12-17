import { randomUUID } from 'node:crypto';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminGenreResponseSchema,
  adminMovieListResponseSchema,
  adminMovieResponseSchema,
  errorSchema,
  genreListResponseSchema,
  movieItemsResponseSchema,
  movieListResponseSchema,
  movieResponseSchema,
} from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';
import { signAccessToken } from '../services/core/src/modules/auth';

const seededMovieId = '00000000-0000-4000-8000-000000000301';
const seededGenreId = '00000000-0000-4000-8000-000000000201';
const databaseUrl = process.env.MOVIES_TEST_DATABASE_URL;

function errorCode(body: unknown) {
  return errorSchema.parse(body).error.code;
}

describe('Movies API documentation', () => {
  it('publishes public and admin movie paths', async () => {
    const response = await request(createApp())
      .get('/openapi.json')
      .expect(200);
    expect(response.body.paths['/api/v1/movies'].get).toBeDefined();
    expect(
      response.body.paths['/api/v1/admin/movies/{movieId}'].delete.responses[
        '409'
      ],
    ).toBeDefined();
  });
});

describe.skipIf(!databaseUrl)('Movies API with PostgreSQL', () => {
  const schema = `movies_test_${randomUUID().replaceAll('-', '')}`;
  let admin: Knex | undefined;
  let database: Knex;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let customerToken: string;

  beforeAll(async () => {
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
    for (const seed of [
      '003_movies_demo.cjs',
      '004_cinemas_demo.cjs',
      '006_showtimes_booking_demo.cjs',
    ]) {
      await database.seed.run({ specific: seed });
    }
    app = createApp({ database });
    adminToken = (
      await signAccessToken({
        userId: randomUUID(),
        role: 'admin',
        cinemaIds: [],
      })
    ).accessToken;
    customerToken = (
      await signAccessToken({
        userId: randomUUID(),
        role: 'customer',
        cinemaIds: [],
      })
    ).accessToken;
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

  describe('public catalogue', () => {
    it('lists now-showing movies with genres and pagination', async () => {
      const response = await request(app)
        .get('/api/v1/movies?pageSize=3')
        .expect(200);
      const body = movieListResponseSchema.parse(response.body);
      expect(body.data).toHaveLength(3);
      expect(body.pagination.total).toBeGreaterThan(3);
      expect(body.data.every((m) => m.releaseState === 'now-showing')).toBe(
        true,
      );
      expect(body.data.every((m) => m.status === 'active')).toBe(true);
      expect(body.data[0].genres.length).toBeGreaterThan(0);
    });

    it('lists coming-soon movies by release date', async () => {
      const response = await request(app)
        .get('/api/v1/movies?releaseState=coming-soon')
        .expect(200);
      const dates = movieListResponseSchema
        .parse(response.body)
        .data.map((m) => m.releaseDate);
      expect(dates.length).toBeGreaterThan(0);
      expect(dates).toEqual([...dates].sort());
    });

    it('finds Vietnamese titles without accents', async () => {
      const response = await request(app)
        .get('/api/v1/movies?q=mua%20hoa%20da')
        .expect(200);
      const titles = movieListResponseSchema
        .parse(response.body)
        .data.map((m) => m.title);
      expect(titles).toContain('Mùa Hoa Đá');
    });

    it.each(["' OR 1=1 --", '%', '_'])(
      'treats %s in q as plain text',
      async (q) => {
        const response = await request(app)
          .get('/api/v1/movies')
          .query({ q })
          .expect(200);
        expect(movieListResponseSchema.parse(response.body).data).toEqual([]);
      },
    );

    it.each([
      { sort: "' OR 1=1 --" },
      { pageSize: '101' },
      { orderBy: 'title' },
    ])('rejects query %o with 400', async (query) => {
      const response = await request(app)
        .get('/api/v1/movies')
        .query(query)
        .expect(400);
      expect(errorCode(response.body)).toBe('VALIDATION_ERROR');
    });

    it('filters by upcoming showtimes', async () => {
      const showing = await request(app)
        .get('/api/v1/movies?format=2D')
        .expect(200);
      expect(
        movieListResponseSchema.parse(showing.body).data.map((m) => m.id),
      ).toEqual([seededMovieId]);
      const none = await request(app)
        .get('/api/v1/movies?format=IMAX')
        .expect(200);
      expect(movieListResponseSchema.parse(none.body).data).toEqual([]);
    });

    it('suggests movies for autocomplete', async () => {
      const response = await request(app)
        .get('/api/v1/movies/suggestions?q=mua')
        .expect(200);
      const items = movieItemsResponseSchema.parse(response.body).data;
      expect(items.length).toBeLessThanOrEqual(6);
      expect(items[0].title).toBe('Mùa Hoa Đá');
    });

    it('returns featured movies in rank order', async () => {
      const response = await request(app)
        .get('/api/v1/movies/featured')
        .expect(200);
      const ranks = movieItemsResponseSchema
        .parse(response.body)
        .data.map((m) => m.featuredRank ?? 0);
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    });

    it('returns detail, 404 for unknown ids and 400 for bad ids', async () => {
      const detail = await request(app)
        .get(`/api/v1/movies/${seededMovieId}`)
        .expect(200);
      expect(movieResponseSchema.parse(detail.body).data.id).toBe(
        seededMovieId,
      );
      const missing = await request(app)
        .get(`/api/v1/movies/${randomUUID()}`)
        .expect(404);
      expect(errorCode(missing.body)).toBe('MOVIE_NOT_FOUND');
      await request(app).get('/api/v1/movies/demo-movie-01').expect(400);
    });

    it('lists genres', async () => {
      const response = await request(app).get('/api/v1/genres').expect(200);
      expect(genreListResponseSchema.parse(response.body).data.length).toBe(7);
    });
  });

  describe('admin management', () => {
    const newMovie = {
      title: '<script>alert(1)</script> Phim Thử',
      originalTitle: null,
      description: 'Phim tạo trong kiểm thử.',
      durationMinutes: 100,
      releaseDate: '2026-01-01',
      ageRating: 'P',
      status: 'draft',
      genreIds: [seededGenreId],
      director: null,
      cast: null,
      posterUrl: null,
      backdropUrl: null,
      trailerUrl: null,
      featuredRank: null,
    };

    it('requires an admin token', async () => {
      const anonymous = await request(app)
        .get('/api/v1/admin/movies')
        .expect(401);
      expect(errorCode(anonymous.body)).toBe('UNAUTHORIZED');
      const customer = await request(app)
        .get('/api/v1/admin/movies')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(403);
      expect(errorCode(customer.body)).toBe('FORBIDDEN');
    });

    it('creates a draft, publishes it, then deletes it', async () => {
      const auth = { Authorization: `Bearer ${adminToken}` };
      const created = await request(app)
        .post('/api/v1/admin/movies')
        .set(auth)
        .send(newMovie)
        .expect(201);
      const movie = adminMovieResponseSchema.parse(created.body).data;
      expect(movie.title).toBe(newMovie.title);
      await request(app).get(`/api/v1/movies/${movie.id}`).expect(404);

      await request(app)
        .patch(`/api/v1/admin/movies/${movie.id}`)
        .set(auth)
        .send({ status: 'active' })
        .expect(200);
      const search = await request(app)
        .get('/api/v1/movies?q=phim%20thu')
        .expect(200);
      expect(
        movieListResponseSchema.parse(search.body).data.map((m) => m.id),
      ).toContain(movie.id);

      await request(app)
        .delete(`/api/v1/admin/movies/${movie.id}`)
        .set(auth)
        .expect(204);
    });

    it('rejects invalid input and unknown genres', async () => {
      const auth = { Authorization: `Bearer ${adminToken}` };
      const invalid = await request(app)
        .post('/api/v1/admin/movies')
        .set(auth)
        .send({ ...newMovie, durationMinutes: 0 })
        .expect(400);
      expect(errorCode(invalid.body)).toBe('VALIDATION_ERROR');
      const unknownGenre = await request(app)
        .post('/api/v1/admin/movies')
        .set(auth)
        .send({ ...newMovie, genreIds: [randomUUID()] })
        .expect(400);
      expect(errorCode(unknownGenre.body)).toBe('GENRE_NOT_FOUND');
    });

    it('refuses to delete a movie that has showtimes', async () => {
      const response = await request(app)
        .delete(`/api/v1/admin/movies/${seededMovieId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
      expect(errorCode(response.body)).toBe('MOVIE_HAS_SHOWTIMES');
      const list = await request(app)
        .get('/api/v1/admin/movies?status=active&pageSize=100')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const seeded = adminMovieListResponseSchema
        .parse(list.body)
        .data.find((m) => m.id === seededMovieId);
      expect(seeded?.showtimeCount).toBeGreaterThan(0);
    });

    it('manages genres with duplicate and in-use checks', async () => {
      const auth = { Authorization: `Bearer ${adminToken}` };
      const created = await request(app)
        .post('/api/v1/admin/genres')
        .set(auth)
        .send({ name: 'Hoạt Hình' })
        .expect(201);
      const genre = adminGenreResponseSchema.parse(created.body).data;
      expect(genre.slug).toBe('hoat-hinh');
      const duplicate = await request(app)
        .post('/api/v1/admin/genres')
        .set(auth)
        .send({ name: 'hoạt hình' })
        .expect(409);
      expect(errorCode(duplicate.body)).toBe('GENRE_EXISTS');
      const inUse = await request(app)
        .delete(`/api/v1/admin/genres/${seededGenreId}`)
        .set(auth)
        .expect(409);
      expect(errorCode(inUse.body)).toBe('GENRE_IN_USE');
      await request(app)
        .delete(`/api/v1/admin/genres/${genre.id}`)
        .set(auth)
        .expect(204);
    });
  });
});
