import { randomUUID } from 'node:crypto';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminGenreResponseSchema,
  adminMovieListResponseSchema,
  adminMovieResponseSchema,
  assistantIntentResponseSchema,
  errorSchema,
  genreListResponseSchema,
  movieItemsResponseSchema,
  movieListResponseSchema,
  movieResponseSchema,
  scheduleListSchema,
  seatAvailabilityResponseSchema,
  showtimeOptionsResponseSchema,
} from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';
import {
  AssistantModelError,
  type AssistantModelRequest,
} from '../services/core/src/modules/assistant/assistant.model';
import { signAccessToken } from '../services/core/src/modules/auth';

const seededMovieId = '00000000-0000-4000-8000-000000000301';
const seededGenreId = '00000000-0000-4000-8000-000000000211';
const databaseUrl = process.env.MOVIES_TEST_DATABASE_URL;
const runPgTests = Boolean(databaseUrl) || process.env.REQUIRE_PG_TESTS === '1';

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

describe.skipIf(!runPgTests)('Movies API with PostgreSQL', () => {
  const schema = `movies_test_${randomUUID().replaceAll('-', '')}`;
  let admin: Knex | undefined;
  let database: Knex;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let customerToken: string;

  beforeAll(async () => {
    if (!databaseUrl)
      throw new Error('Set MOVIES_TEST_DATABASE_URL to a test database');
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
      '002_auth_demo.cjs',
      '003_movies_demo.cjs',
      '004_cinemas_demo.cjs',
      '006_showtimes_booking_demo.cjs',
    ]) {
      await database.seed.run({ specific: seed });
    }
    app = createApp({ database });
    adminToken = (
      await signAccessToken({
        userId: '00000000-0000-4000-8000-000000000001',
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

  describe('assistant', () => {
    it('gives the model only public movies and returns real ids', async () => {
      const requests: AssistantModelRequest[] = [];
      const assistant = createApp({
        database,
        assistantModel: {
          async generateJson(input) {
            requests.push(input);
            return {
              kind: 'schedule',
              movie: 'M1',
              cinema: 'C1',
              date: 'none',
              timeSlot: 'none',
              format: 'IMAX',
              picks: [],
            };
          },
        },
      });
      const response = await request(assistant)
        .post('/api/v1/assistant/intents')
        .send({ question: 'Suất IMAX?' })
        .expect(200);
      const { data } = assistantIntentResponseSchema.parse(response.body);
      const movie = await database('movies')
        .where({ id: data.movieId })
        .first();
      const cinema = await database('cinemas')
        .where({ id: data.cinemaId })
        .first();
      expect(movie?.status).toBe('active');
      expect(cinema?.is_active).toBe(true);

      const hidden = await database('movies')
        .whereNot({ status: 'active' })
        .pluck<string[]>('title');
      expect(hidden.length).toBeGreaterThan(0);
      expect(requests[0]?.instructions).toContain('"bookable":true');
      for (const title of hidden) {
        expect(requests[0]?.instructions).not.toContain(title);
      }
    });

    it('answers 503 without leaking the provider error', async () => {
      const assistant = createApp({
        database,
        assistantModel: {
          generateJson: () =>
            Promise.reject(new AssistantModelError('http_429')),
        },
      });
      const response = await request(assistant)
        .post('/api/v1/assistant/intents')
        .send({ question: 'Phim gì hay?' })
        .expect(503);
      expect(errorCode(response.body)).toBe('ASSISTANT_UNAVAILABLE');
      expect(JSON.stringify(response.body)).not.toContain('429');
    });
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
      await database('movies')
        .where({ id: '00000000-0000-4000-8000-000000000310' })
        .update({ release_date: database.raw('CURRENT_DATE + 30') });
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
        .get('/api/v1/movies?q=the%20gioi%20phep%20thuat')
        .expect(200);
      const titles = movieListResponseSchema
        .parse(response.body)
        .data.map((m) => m.title);
      expect(titles).toContain('Hexed: Thế Giới Phép Thuật');
    });

    it('finds movies by director or cast after title matches', async () => {
      const [byPerson, byTitle] = [
        '00000000-0000-4000-8000-000000000301',
        '00000000-0000-4000-8000-000000000302',
      ];
      const before = await database('movies')
        .whereIn('id', [byPerson, byTitle])
        .select('id', 'title', 'director', 'cast_members');
      await database('movies')
        .where({ id: byPerson })
        .update({ director: 'Lê Quang Zorba', cast_members: 'An Nhiên' });
      await database('movies')
        .where({ id: byTitle })
        .update({ title: 'Zorba trở lại' });
      const ids = async (path: string, q: string) => {
        const response = await request(app)
          .get(`/api/v1${path}`)
          .query({ q })
          .expect(200);
        return movieItemsResponseSchema
          .parse(response.body)
          .data.map((m) => m.id);
      };
      try {
        for (const path of ['/movies', '/movies/suggestions']) {
          expect(await ids(path, 'zorba')).toEqual([byTitle, byPerson]);
          expect(await ids(path, 'an nhien')).toEqual([byPerson]);
          expect(await ids(path, 'orba')).toEqual([byTitle]);
          expect(await ids(path, 'nh')).not.toContain(byPerson);
        }
      } finally {
        for (const { id, ...values } of before) {
          await database('movies').where({ id }).update(values);
        }
      }
    });

    it('suggests related movies that share a genre', async () => {
      const genresOf = (movie: { genres: { id: string }[] }) =>
        movie.genres.map((genre) => genre.id);
      const source = movieResponseSchema.parse(
        (await request(app).get(`/api/v1/movies/${seededMovieId}`)).body,
      ).data;
      const response = await request(app)
        .get(`/api/v1/movies/${seededMovieId}/related`)
        .expect(200);
      const { data } = movieItemsResponseSchema.parse(response.body);
      expect(data.length).toBeGreaterThan(0);
      expect(data.length).toBeLessThanOrEqual(4);
      expect(data.map((m) => m.id)).not.toContain(seededMovieId);
      for (const related of data) {
        expect(related.status).toBe('active');
        expect(
          genresOf(related).some((id) => genresOf(source).includes(id)),
        ).toBe(true);
      }
      const open = data.map((m) => Boolean(m.nextShowtime));
      expect(open).toEqual([...open].sort((a, b) => Number(b) - Number(a)));

      const missing = await request(app)
        .get(`/api/v1/movies/${randomUUID()}/related`)
        .expect(404);
      expect(errorCode(missing.body)).toBe('MOVIE_NOT_FOUND');
    });

    it.each(["' OR 1=1 --", '%', '_', '%%%'])(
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

    it('returns movies that have any of the chosen genres', async () => {
      const list = async (query: Record<string, string>) => {
        const response = await request(app)
          .get('/api/v1/movies')
          .query({ pageSize: '100', ...query })
          .expect(200);
        return movieListResponseSchema.parse(response.body).data;
      };
      const all = await list({});
      const [first, second] = [
        ...new Set(all.flatMap((m) => m.genres.map((genre) => genre.id))),
      ];
      const has = (id: string) => (m: (typeof all)[number]) =>
        m.genres.some((genre) => genre.id === id);
      const both = await list({ genreId: `${first},${second}` });
      expect(both.map((m) => m.id).sort()).toEqual(
        all
          .filter((m) => has(first!)(m) || has(second!)(m))
          .map((m) => m.id)
          .sort(),
      );
      expect(both.length).toBeGreaterThan(
        both.filter((m) => has(first!)(m) && has(second!)(m)).length,
      );
    });

    it('sorts by duration', async () => {
      const response = await request(app)
        .get('/api/v1/movies?sort=duration&pageSize=100')
        .expect(200);
      const minutes = movieListResponseSchema
        .parse(response.body)
        .data.map((m) => m.durationMinutes);
      expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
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
        .get('/api/v1/movies/suggestions?q=hex')
        .expect(200);
      const items = movieItemsResponseSchema.parse(response.body).data;
      expect(items.length).toBeLessThanOrEqual(6);
      expect(items[0].title).toBe('Hexed: Thế Giới Phép Thuật');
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

    it('falls back to now-showing movies when none is ranked', async () => {
      const ranked = await database('movies')
        .whereNotNull('featured_rank')
        .select('id', 'featured_rank');
      await database('movies').update({ featured_rank: null });
      try {
        const response = await request(app)
          .get('/api/v1/movies/featured')
          .expect(200);
        const { data } = movieItemsResponseSchema.parse(response.body);
        expect(data.length).toBeGreaterThan(0);
        expect(data.length).toBeLessThanOrEqual(7);
        expect(
          data.every(
            (m) => m.status === 'active' && m.releaseState === 'now-showing',
          ),
        ).toBe(true);
        expect(data[0].id).toBe(seededMovieId);
        expect(data[0].nextShowtime).not.toBeNull();
      } finally {
        for (const { id, featured_rank } of ranked) {
          await database('movies').where({ id }).update({ featured_rank });
        }
      }
    });

    it('lists movies with open showtimes first unless a sort is given', async () => {
      const list = async (query: Record<string, string>) => {
        const response = await request(app)
          .get('/api/v1/movies')
          .query({ pageSize: '100', ...query })
          .expect(200);
        return movieListResponseSchema.parse(response.body).data;
      };
      const open = (await list({})).map((m) => Boolean(m.nextShowtime));
      expect(open).toContain(true);
      expect(open).toContain(false);
      expect(open).toEqual([...open].sort((a, b) => Number(b) - Number(a)));

      const dates = (await list({ sort: 'releaseDate' })).map(
        (m) => m.releaseDate,
      );
      expect(dates).toEqual([...dates].sort());
    });

    it.each(['/movies', '/movies/featured', '/genres'])(
      'lets browsers revalidate %s and get 304 when nothing changed',
      async (path) => {
        const first = await request(app).get(`/api/v1${path}`).expect(200);
        expect(first.headers['cache-control']).toBe(
          'public, max-age=0, s-maxage=10, must-revalidate',
        );
        await request(app)
          .get(`/api/v1${path}`)
          .set('If-None-Match', first.headers.etag)
          .expect(304);
      },
    );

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
      expect(genreListResponseSchema.parse(response.body).data.length).toBe(11);
    });
  });

  it('keeps edited movies when the demo seed runs again', async () => {
    const edited = '00000000-0000-4000-8000-000000000303';
    const before = await database('movies').where({ id: edited }).first();
    expect(before.poster_url).toMatch(/^https:\/\/image\.tmdb\.org\//);
    expect(before.backdrop_url).toMatch(/^https:\/\/image\.tmdb\.org\//);

    await database('movies')
      .where({ id: edited })
      .update({ title: 'Phim đã đổi tên', poster_url: null });
    await database.seed.run({ specific: '003_movies_demo.cjs' });
    const after = await database('movies').where({ id: edited }).first();

    await database('movies')
      .where({ id: edited })
      .update({ title: before.title, poster_url: before.poster_url });

    expect(after.title).toBe('Phim đã đổi tên');
    expect(after.poster_url).toBeNull();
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

    it('rejects a non-existent or locked admin JWT with live access check', async () => {
      const ghostToken = (
        await signAccessToken({
          userId: randomUUID(),
          role: 'admin',
          cinemaIds: [],
        })
      ).accessToken;
      const ghost = await request(app)
        .get('/api/v1/admin/movies')
        .set('Authorization', `Bearer ${ghostToken}`)
        .expect(403);
      expect(errorCode(ghost.body)).toBe('FORBIDDEN');

      const lockedAdminId = randomUUID();
      await database('users').insert({
        id: lockedAdminId,
        email: `locked-admin-${lockedAdminId}@sky.test`,
        password_hash: null,
        full_name: 'Locked Admin',
        role: 'admin',
        status: 'locked',
        locked_at: new Date(),
        locked_reason: 'Locked for test',
      });
      const lockedToken = (
        await signAccessToken({
          userId: lockedAdminId,
          role: 'admin',
          cinemaIds: [],
        })
      ).accessToken;
      const locked = await request(app)
        .get('/api/v1/admin/movies')
        .set('Authorization', `Bearer ${lockedToken}`)
        .expect(403);
      expect(errorCode(locked.body)).toBe('FORBIDDEN');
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

    it('filters the admin list by condition and sorts it', async () => {
      const list = async (query: Record<string, string>) => {
        const response = await request(app)
          .get('/api/v1/admin/movies')
          .query({ pageSize: '100', ...query })
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200);
        return adminMovieListResponseSchema.parse(response.body).data;
      };
      const all = await list({});
      const idsOf = (movies: { id: string }[]) =>
        movies.map((m) => m.id).sort();
      const expectCondition = async (
        condition: string,
        matches: (movie: (typeof all)[number]) => boolean,
      ) =>
        expect(idsOf(await list({ condition }))).toEqual(
          idsOf(all.filter(matches)),
        );
      await expectCondition(
        'now-showing',
        (m) => m.releaseState === 'now-showing',
      );
      await expectCondition(
        'coming-soon',
        (m) => m.releaseState === 'coming-soon',
      );
      await expectCondition(
        'no-showtimes',
        (m) => m.upcomingShowtimeCount === 0,
      );
      await expectCondition('featured', (m) => m.featuredRank !== null);
      await expectCondition(
        'missing-media',
        (m) => m.posterUrl === null || m.trailerUrl === null,
      );

      const dates = (await list({ sort: '-releaseDate' })).map(
        (m) => m.releaseDate,
      );
      expect(dates).toEqual([...dates].sort().reverse());
      const ranks = (
        await list({ sort: 'featured', condition: 'featured' })
      ).map((m) => m.featuredRank ?? 0);
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b));

      await request(app)
        .get('/api/v1/admin/movies?condition=anything')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);
    });

    it('changes the age rating or featured rank alone', async () => {
      const before = await database('movies')
        .where({ id: seededMovieId })
        .first();
      const patch = async (body: object) => {
        const response = await request(app)
          .patch(`/api/v1/admin/movies/${seededMovieId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send(body)
          .expect(200);
        return adminMovieResponseSchema.parse(response.body).data;
      };
      try {
        expect(await patch({ ageRating: 'T16' })).toMatchObject({
          ageRating: 'T16',
          title: before.title,
          featuredRank: before.featured_rank,
        });
        expect(await patch({ featuredRank: null })).toMatchObject({
          ageRating: 'T16',
          featuredRank: null,
        });
      } finally {
        await database('movies').where({ id: seededMovieId }).update({
          age_rating: before.age_rating,
          featured_rank: before.featured_rank,
        });
      }
    });

    it('rejects a release date after a scheduled showtime', async () => {
      const auth = { Authorization: `Bearer ${adminToken}` };
      const url = `/api/v1/admin/movies/${seededMovieId}`;
      const { release_date: original, first_date: firstDate } = await database(
        'movies as m',
      )
        .where('m.id', seededMovieId)
        .first(
          database.raw(`to_char(m.release_date, 'YYYY-MM-DD') as release_date`),
          database.raw(
            `(SELECT to_char(min(s.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')
              FROM showtimes s WHERE s.movie_id = m.id) as first_date`,
          ),
        );
      const rejected = await request(app)
        .patch(url)
        .set(auth)
        .send({ releaseDate: '2099-01-01', title: 'Không được lưu' })
        .expect(409);
      expect(errorSchema.parse(rejected.body).error).toMatchObject({
        code: 'RELEASE_AFTER_SHOWTIME',
        details: { firstShowtimeDate: firstDate },
      });
      const kept = await request(app).get(url).set(auth).expect(200);
      expect(adminMovieResponseSchema.parse(kept.body).data).toMatchObject({
        releaseDate: original,
      });
      expect(kept.body.data.title).not.toBe('Không được lưu');

      await request(app)
        .patch(url)
        .set(auth)
        .send({ releaseDate: firstDate })
        .expect(200);
      await request(app)
        .patch(url)
        .set(auth)
        .send({ releaseDate: original })
        .expect(200);
    });

    it('ignores cancelled showtimes when moving the release date', async () => {
      const auth = { Authorization: `Bearer ${adminToken}` };
      const created = await request(app)
        .post('/api/v1/admin/movies')
        .set(auth)
        .send(newMovie)
        .expect(201);
      const { id } = adminMovieResponseSchema.parse(created.body).data;
      const room = await database('rooms').first('id');
      const showtime = {
        id: randomUUID(),
        movie_id: id,
        room_id: room.id,
        format: '2D',
        status: 'cancelled',
        starts_at: '2026-03-01T03:00:00Z',
        ends_at: '2026-03-01T05:00:00Z',
      };
      await database('showtimes').insert(showtime);
      try {
        await request(app)
          .patch(`/api/v1/admin/movies/${id}`)
          .set(auth)
          .send({ releaseDate: '2026-06-01' })
          .expect(200);
      } finally {
        await database('showtimes').where({ id: showtime.id }).delete();
        await database('movies').where({ id }).delete();
      }
    });

    it('counts upcoming showtimes and their paid bookings', async () => {
      const read = async () => {
        const response = await request(app)
          .get(`/api/v1/admin/movies/${seededMovieId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200);
        return adminMovieResponseSchema.parse(response.body).data;
      };
      const showtimes = await database('showtimes')
        .where({ movie_id: seededMovieId, status: 'on_sale' })
        .where('starts_at', '>', database.fn.now())
        .select('id');
      const before = await read();
      expect(before.upcomingShowtimeCount).toBe(showtimes.length);
      expect(showtimes.length).toBeGreaterThan(0);

      const holds: string[] = [];
      for (const status of ['confirmed', 'cancelled']) {
        const [hold] = await database('seat_holds')
          .insert({
            holder_type: 'guest',
            showtime_id: showtimes[0].id,
            guest_session_hash: 'a'.repeat(64),
            status: 'converted',
            expires_at: new Date(Date.now() + 60_000),
          })
          .returning('id');
        holds.push(hold.id);
        await database('bookings').insert({
          booking_code: `TEST-${status}`,
          seat_hold_id: hold.id,
          showtime_id: showtimes[0].id,
          guest_session_hash: 'a'.repeat(64),
          customer_name: 'Khách thử',
          customer_email: 'khach@sky.test',
          customer_phone: '0900000000',
          seats_subtotal_vnd: 75_000,
          total_vnd: 75_000,
          status,
          hold_expires_at: new Date(),
        });
      }
      try {
        expect((await read()).upcomingBookingCount).toBe(
          (before.upcomingBookingCount ?? 0) + 1,
        );
      } finally {
        await database('bookings').whereIn('seat_hold_id', holds).delete();
        await database('seat_holds').whereIn('id', holds).delete();
      }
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

  describe('showtime filters', () => {
    const dayMs = 24 * 60 * 60_000;
    const dayFromNow = (days: number) =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(new Date(Date.now() + days * dayMs));
    const movie = (n: number) => `00000000-0000-4000-8000-000000000${300 + n}`;
    const tomorrow = dayFromNow(1);
    const cinemaId = randomUUID();
    const standardRoomId = randomUUID();
    const imaxRoomId = randomUUID();

    async function addShowtime(
      roomId: string,
      movieId: string,
      format: string,
      startsAt: string | Date,
    ) {
      const id = randomUUID();
      const start =
        startsAt instanceof Date ? startsAt : new Date(`${startsAt}:00+07:00`);
      await database('showtimes').insert({
        id,
        room_id: roomId,
        movie_id: movieId,
        format,
        status: 'on_sale',
        starts_at: start,
        ends_at: new Date(start.getTime() + 60 * 60_000),
      });
      await database('price_rules').insert([
        { showtime_id: id, seat_type: 'standard', price_vnd: 75_000 },
        { showtime_id: id, seat_type: 'vip', price_vnd: 95_000 },
      ]);
      return id;
    }

    async function takeSeats(
      showtimeId: string,
      seats: { id: string; code: string; seat_type: string }[],
      status: 'held' | 'confirmed' | 'pending_payment',
      expiresInMs = 60_000,
    ) {
      const guest = randomUUID().replaceAll('-', '').repeat(2);
      const createdAt = new Date(Date.now() - 3_600_000);
      const expiresAt = new Date(Date.now() + expiresInMs);
      const [hold] = await database('seat_holds')
        .insert({
          showtime_id: showtimeId,
          holder_type: 'guest',
          guest_session_hash: guest,
          status: status === 'held' ? 'active' : 'converted',
          created_at: createdAt,
          expires_at: expiresAt,
        })
        .returning('id');
      const items = seats.map((seat) => ({
        showtime_id: showtimeId,
        seat_id: seat.id,
        seat_code: seat.code,
        seat_type: seat.seat_type,
        seat_count: seat.seat_type === 'couple' ? 2 : 1,
        unit_price_vnd: 75_000,
      }));
      if (status === 'held') {
        await database('seat_hold_items').insert(
          items.map((item) => ({ ...item, hold_id: hold.id })),
        );
        return;
      }
      const [booking] = await database('bookings')
        .insert({
          booking_code: `TEST-${randomUUID().slice(0, 8)}`,
          seat_hold_id: hold.id,
          showtime_id: showtimeId,
          guest_session_hash: guest,
          customer_name: 'Khách thử',
          customer_email: 'khach@sky.test',
          customer_phone: '0900000000',
          seats_subtotal_vnd: 75_000,
          total_vnd: 75_000,
          status,
          hold_expires_at: expiresAt,
        })
        .returning('id');
      await database('booking_seats').insert(
        items.map((item) => ({ ...item, booking_id: booking.id })),
      );
    }

    async function movieIds(query: Record<string, string>) {
      const response = await request(app)
        .get('/api/v1/movies')
        .query({ ...query, pageSize: '100' })
        .expect(200);
      return movieListResponseSchema
        .parse(response.body)
        .data.map((item) => item.id)
        .sort();
    }

    async function scheduledMovieIds(query: Record<string, string>) {
      const response = await request(app)
        .get('/api/v1/showtimes')
        .query({ ...query, pageSize: '100' })
        .expect(200);
      const { data } = scheduleListSchema.parse(response.body);
      return [...new Set(data.map((showtime) => showtime.movieId))].sort();
    }

    beforeAll(async () => {
      await database('cinemas').insert({
        id: cinemaId,
        code: 'FILTER-CINEMA',
        name: 'Rạp kiểm thử bộ lọc',
        address: 'Địa chỉ kiểm thử',
      });
      await database('rooms').insert([
        {
          id: standardRoomId,
          cinema_id: cinemaId,
          code: 'STANDARD',
          name: 'Phòng thường',
        },
        {
          id: imaxRoomId,
          cinema_id: cinemaId,
          code: 'IMAX',
          name: 'Phòng IMAX',
        },
      ]);
      await database('seats').insert(
        [standardRoomId, imaxRoomId].flatMap((roomId) => [
          {
            room_id: roomId,
            code: 'A1',
            row_label: 'A',
            column_number: 1,
            seat_type: 'standard',
          },
          {
            room_id: roomId,
            code: 'B1',
            row_label: 'B',
            column_number: 1,
            seat_type: 'vip',
          },
        ]),
      );
      await addShowtime(standardRoomId, movie(2), '2D', `${tomorrow}T09:00`);
      await addShowtime(standardRoomId, movie(3), '3D', `${tomorrow}T14:00`);
      await addShowtime(standardRoomId, movie(7), '2D', `${tomorrow}T20:30`);
      await addShowtime(imaxRoomId, movie(7), 'IMAX', `${tomorrow}T09:00`);
      await addShowtime(imaxRoomId, movie(4), 'IMAX', `${tomorrow}T19:00`);
      await addShowtime(imaxRoomId, movie(5), 'IMAX', `${dayFromNow(2)}T22:30`);
    });

    it.each([
      ['cinema', { cinemaId }, { cinemaId }, [2, 3, 4, 5, 7]],
      ['date', { date: tomorrow }, { date: tomorrow }, [2, 3, 4, 7]],
      ['format', { format: 'IMAX' }, { format: 'IMAX' }, [4, 5, 7]],
      [
        'morning',
        { cinemaId, timeSlot: 'morning' },
        { cinemaId, toTime: '12:00' },
        [2, 7],
      ],
      [
        'afternoon',
        { cinemaId, timeSlot: 'afternoon' },
        { cinemaId, fromTime: '12:00', toTime: '17:00' },
        [3],
      ],
      [
        'late',
        { cinemaId, timeSlot: 'late' },
        { cinemaId, fromTime: '22:00' },
        [5],
      ],
      [
        'one showtime matching every condition',
        { cinemaId, date: tomorrow, format: 'IMAX', timeSlot: 'evening' },
        {
          cinemaId,
          date: tomorrow,
          format: 'IMAX',
          fromTime: '17:00',
          toTime: '22:00',
        },
        [4],
      ],
    ])(
      'filters by %s like the public schedule',
      async (_name, movieQuery, scheduleQuery, expected) => {
        const ids = expected.map(movie);
        expect(await movieIds(movieQuery)).toEqual(ids);
        expect(await scheduledMovieIds(scheduleQuery)).toEqual(ids);
      },
    );

    it('returns the nearest open showtime matching the filters', async () => {
      const nextOf = async (query: Record<string, string>) => {
        const response = await request(app)
          .get('/api/v1/movies')
          .query({ cinemaId, ...query })
          .expect(200);
        return movieListResponseSchema
          .parse(response.body)
          .data.find((item) => item.id === movie(7))?.nextShowtime;
      };
      expect(await nextOf({})).toMatchObject({
        cinemaName: 'Rạp kiểm thử bộ lọc',
        startsAtIso: new Date(`${tomorrow}T09:00:00+07:00`).toISOString(),
      });
      expect(await nextOf({ format: '2D' })).toMatchObject({
        startsAtIso: new Date(`${tomorrow}T20:30:00+07:00`).toISOString(),
      });
    });

    it('sorts by the nearest showtime matching the filters', async () => {
      const list = async (query: Record<string, string>) => {
        const response = await request(app)
          .get('/api/v1/movies')
          .query({ sort: 'nextShowtime', pageSize: '100', ...query })
          .expect(200);
        return movieListResponseSchema.parse(response.body).data;
      };
      expect(
        (await list({ cinemaId, format: '2D' })).map((item) => item.id),
      ).toEqual([movie(2), movie(7)]);

      const starts = (await list({})).map(
        (item) => item.nextShowtime?.startsAtIso ?? null,
      );
      const open = starts.filter((value) => value !== null);
      expect(open.length).toBeGreaterThan(1);
      expect(open).toEqual([...open].sort());
      expect(starts.slice(open.length).every((value) => value === null)).toBe(
        true,
      );
    });

    it('lists filter options that match the public schedule', async () => {
      const response = await request(app)
        .get('/api/v1/movies/showtime-options')
        .expect(200);
      const { data } = showtimeOptionsResponseSchema.parse(response.body);
      const rows: { movieId: string; cinemaId: string; startsAtIso: string }[] =
        [];
      for (let page = 1; ; page += 1) {
        const schedule = scheduleListSchema.parse(
          (
            await request(app)
              .get('/api/v1/showtimes')
              .query({ page: String(page), pageSize: '100' })
              .expect(200)
          ).body,
        );
        rows.push(...schedule.data);
        if (page * 100 >= schedule.pagination.total) break;
      }
      const dayOf = (iso: string) =>
        new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);
      const unique = (values: string[]) => [...new Set(values)].sort();
      expect(data.dates).toEqual(
        unique(rows.map((row) => dayOf(row.startsAtIso))),
      );
      expect(data.cinemas.map((cinema) => cinema.id).sort()).toEqual(
        unique(rows.map((row) => row.cinemaId)),
      );
      expect(
        data.movies
          .flatMap(({ id, dates }) => dates.map((date) => `${id} ${date}`))
          .sort(),
      ).toEqual(
        unique(rows.map((row) => `${row.movieId} ${dayOf(row.startsAtIso)}`)),
      );
    });

    it('reports showtimes that are nearly full or sold out', async () => {
      const fullCinemaId = randomUUID();
      const roomId = randomUUID();
      await database('cinemas').insert({
        id: fullCinemaId,
        code: 'FULL-CINEMA',
        name: 'Rạp đông khách',
        address: 'Địa chỉ kiểm thử',
      });
      await database('rooms').insert({
        id: roomId,
        cinema_id: fullCinemaId,
        code: 'FULL',
        name: 'Phòng 10 chỗ',
      });
      const seats = await database('seats')
        .insert([
          ...Array.from({ length: 8 }, (_, index) => ({
            room_id: roomId,
            code: `A${index + 1}`,
            row_label: 'A',
            column_number: index + 1,
            seat_type: 'standard',
          })),
          {
            room_id: roomId,
            code: 'B1-B2',
            row_label: 'B',
            column_number: 1,
            seat_type: 'couple',
          },
        ])
        .returning(['id', 'code', 'seat_type']);
      const day = dayFromNow(3);
      const full = await addShowtime(roomId, movie(2), '2D', `${day}T09:00`);
      const later = await addShowtime(
        roomId,
        movie(2),
        '2D',
        `${dayFromNow(6)}T09:00`,
      );
      await database('price_rules').insert(
        [full, later].map((showtime_id) => ({
          showtime_id,
          seat_type: 'couple',
          price_vnd: 150_000,
        })),
      );
      const [a7, a8] = seats.slice(6, 8);
      const availability = async (query: Record<string, string> = {}) => {
        const response = await request(app)
          .get('/api/v1/movies/seat-availability')
          .query({ cinemaId: fullCinemaId, ...query })
          .expect(200);
        return seatAvailabilityResponseSchema.parse(response.body).data;
      };
      const low = [{ showtimeId: full, availability: 'low' }];
      const nextShowtimeId = async () => {
        const response = await request(app)
          .get('/api/v1/movies')
          .query({ cinemaId: fullCinemaId })
          .expect(200);
        return movieListResponseSchema.parse(response.body).data[0]
          ?.nextShowtime?.id;
      };

      expect(await availability()).toEqual([]);
      await takeSeats(full, [...seats.slice(0, 6), seats[8]], 'confirmed');
      await takeSeats(full, [a7], 'held', -1_000);
      await database('seat_hold_items').update({ is_active: false });
      await takeSeats(full, [a7], 'pending_payment', -1_000);
      expect(await availability()).toEqual([]);

      await takeSeats(full, [a8], 'held');
      expect(await availability()).toEqual(low);
      await database('booking_seats')
        .where({ seat_id: a7.id })
        .update({ is_active: false });
      await takeSeats(full, [a7], 'held');
      expect(await availability()).toEqual(low);
      expect(await nextShowtimeId()).toBe(full);

      await takeSeats(full, [a7, a8], 'confirmed');
      expect(await availability()).toEqual([
        { showtimeId: full, availability: 'sold-out' },
      ]);
      expect(await availability({ movieId: movie(2), date: day })).toHaveLength(
        1,
      );
      expect(await availability({ movieId: movie(3) })).toEqual([]);
      expect(await availability({ date: dayFromNow(6) })).toEqual([]);
      expect(await nextShowtimeId()).toBe(later);

      await request(app)
        .get('/api/v1/movies/seat-availability?date=hom-nay')
        .expect(400);
      await database('cinemas')
        .where({ id: fullCinemaId })
        .update({ is_active: false });
      expect(await availability()).toEqual([]);
    });

    it('returns null as nearest showtime when the cinema is closed', async () => {
      const nextOf = async () => {
        const response = await request(app)
          .get(`/api/v1/movies/${movie(5)}`)
          .expect(200);
        return movieResponseSchema.parse(response.body).data.nextShowtime;
      };
      expect(await nextOf()).not.toBeNull();
      await database('cinemas')
        .where({ id: cinemaId })
        .update({ is_active: false });
      try {
        expect(await nextOf()).toBeNull();
      } finally {
        await database('cinemas')
          .where({ id: cinemaId })
          .update({ is_active: true });
      }
    });

    it.each([
      ['room', 'rooms', imaxRoomId],
      ['cinema', 'cinemas', cinemaId],
    ])('hides movies shown only in a closed %s', async (_name, table, id) => {
      await database(table).where({ id }).update({ is_active: false });
      try {
        expect(await movieIds({ format: 'IMAX' })).toEqual([]);
      } finally {
        await database(table).where({ id }).update({ is_active: true });
      }
    });

    it('hides movies whose showtimes miss a seat price', async () => {
      const imaxShowtimes = database('showtimes')
        .where({ room_id: imaxRoomId })
        .select('id');
      const removed = await database('price_rules')
        .whereIn('showtime_id', imaxShowtimes)
        .where({ seat_type: 'vip' })
        .delete()
        .returning(['showtime_id', 'seat_type', 'price_vnd']);
      try {
        expect(await movieIds({ format: 'IMAX' })).toEqual([]);
      } finally {
        await database('price_rules').insert(removed);
      }
    });

    it('hides movies when every seat of the room is unavailable', async () => {
      const seats = () => database('seats').where({ room_id: imaxRoomId });
      expect(await movieIds({ format: 'IMAX' })).not.toEqual([]);
      await seats().update({ is_available: false });
      try {
        expect(await movieIds({ format: 'IMAX' })).toEqual([]);
        const schedule = await request(app)
          .get('/api/v1/showtimes')
          .query({ format: 'IMAX' })
          .expect(200);
        expect(scheduleListSchema.parse(schedule.body).data).toEqual([]);
      } finally {
        await seats().update({ is_available: true });
      }
    });

    it('keeps only movies that can still be booked online', async () => {
      const soonCinemaId = randomUUID();
      await database('cinemas').insert({
        id: soonCinemaId,
        code: 'SOON-CINEMA',
        name: 'Rạp sắp chiếu',
        address: 'Địa chỉ kiểm thử',
      });
      const now = Date.now();
      for (const [minutes, movieId] of [
        [16, movie(2)],
        [15, movie(3)],
        [14, movie(4)],
      ] as const) {
        const roomId = randomUUID();
        await database('rooms').insert({
          id: roomId,
          cinema_id: soonCinemaId,
          code: `SOON-${minutes}`,
          name: `Phòng ${minutes}`,
        });
        await database('seats').insert({
          room_id: roomId,
          code: 'A1',
          row_label: 'A',
          column_number: 1,
          seat_type: 'standard',
        });
        await addShowtime(
          roomId,
          movieId,
          '2D',
          new Date(now + minutes * 60_000),
        );
      }

      expect(await movieIds({ cinemaId: soonCinemaId })).toEqual([movie(2)]);
      const schedule = scheduleListSchema.parse(
        (
          await request(app)
            .get('/api/v1/showtimes')
            .query({ cinemaId: soonCinemaId })
            .expect(200)
        ).body,
      );
      expect(
        schedule.data.map(({ movieId, onlineBookingClosed }) => [
          movieId,
          onlineBookingClosed,
        ]),
      ).toEqual([
        [movie(4), true],
        [movie(3), true],
        [movie(2), false],
      ]);
    });
  });
});
