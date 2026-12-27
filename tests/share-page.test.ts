import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import express from 'express';
import knex, { type Knex } from 'knex';
import request from 'supertest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MovieDto, ScheduleItem } from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';
import {
  formatDay,
  formatPrice,
  formatTime,
  groupSchedule,
  summarize,
} from '../services/core/src/modules/share/share-format';
import { MovieSharePage } from '../services/core/src/modules/share/movie-share-page';
import { createShareRouter } from '../services/core/src/modules/share/share.router';

const ORIGIN = 'https://sky.example';
const MOVIE_ID = '00000000-0000-4000-8000-000000000301';
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const movie: MovieDto = {
  id: MOVIE_ID,
  title: 'Dune: Hành Tinh Cát',
  originalTitle: 'Dune: Part Three',
  description: 'Mô tả phim.',
  durationMinutes: 150,
  releaseDate: '2026-12-15',
  ageRating: 'T13',
  status: 'active',
  releaseState: 'now-showing',
  posterUrl: '/images/dune.webp',
  backdropUrl: 'https://image.example/dune-wide.jpg',
  trailerUrl: null,
  director: null,
  cast: null,
  featuredRank: null,
  genres: [],
};

function showtime(
  n: number,
  cinema: number,
  startsAtIso: string,
  changes: Partial<ScheduleItem> = {},
): ScheduleItem {
  return {
    id: uuid(n),
    movieId: MOVIE_ID,
    movieTitle: movie.title,
    ageRating: 'T13',
    durationMinutes: 150,
    posterUrl: null,
    cinemaId: uuid(cinema),
    cinemaName: `SkyCinema ${cinema}`,
    roomId: uuid(501),
    roomName: 'Phòng 1',
    format: '2D',
    status: 'on_sale',
    capacityAtSale: 60,
    startsAtIso,
    endsAtIso: new Date(Date.parse(startsAtIso) + 150 * 60_000).toISOString(),
    minPriceVnd: 75_000,
    onlineBookingClosed: false,
    prices: {},
    ...changes,
  };
}

function render(
  changes: Partial<MovieDto> = {},
  showtimes: ScheduleItem[] = [],
  total = showtimes.length,
) {
  return renderToStaticMarkup(
    createElement(MovieSharePage, {
      movie: { ...movie, ...changes },
      showtimes,
      total,
      origin: ORIGIN,
    }),
  );
}

describe('share page formatting', () => {
  it('uses Vietnam time, date and currency', () => {
    expect(formatTime('2026-12-31T17:05:00.000Z')).toBe('00:05');
    expect(formatDay('2026-12-31T17:05:00.000Z')).toBe('Thứ 6, 01/01/2027');
    expect(formatDay('2027-01-03T03:00:00.000Z')).toBe('Chủ nhật, 03/01/2027');
    expect(formatPrice(95_000)).toBe('95.000\u00a0đ');
  });

  it('shortens the description at a word boundary', () => {
    expect(summarize('Dòng một\n\ndòng hai')).toBe('Dòng một dòng hai');
    const short = summarize('phim hay '.repeat(60));
    expect(short.length).toBeLessThanOrEqual(201);
    expect(short).toMatch(/(phim|hay)…$/);
  });

  it('groups by Vietnam day, then cinema, and keeps the time order', () => {
    const days = groupSchedule([
      showtime(1, 402, '2027-01-05T03:00:00.000Z'),
      showtime(2, 401, '2027-01-05T04:00:00.000Z'),
      showtime(3, 402, '2027-01-05T16:30:00.000Z'),
      showtime(4, 401, '2027-01-05T17:30:00.000Z'),
    ]);
    expect(
      days.map((day) => [
        day.label,
        day.cinemas.map((c) => [c.name, c.showtimes.map((s) => s.id)]),
      ]),
    ).toEqual([
      [
        'Thứ 3, 05/01/2027',
        [
          ['SkyCinema 401', [uuid(2)]],
          ['SkyCinema 402', [uuid(1), uuid(3)]],
        ],
      ],
      ['Thứ 4, 06/01/2027', [['SkyCinema 401', [uuid(4)]]]],
    ]);
  });
});

describe('share page HTML', () => {
  it('has absolute Open Graph links', () => {
    const html = render({ backdropUrl: null });
    expect(html).toContain(
      `<meta property="og:url" content="${ORIGIN}/share/movies/${MOVIE_ID}"/>`,
    );
    expect(html).toContain(
      `<meta property="og:image" content="${ORIGIN}/images/dune.webp"/>`,
    );
    expect(html).toContain('name="twitter:card" content="summary"');
    expect(render()).toContain('content="summary_large_image"');
  });

  it('escapes movie data', () => {
    const attack = '"><script>alert(1)</script>';
    const html = render({
      title: attack,
      description: attack,
      director: attack,
      cast: attack,
    });
    expect(html).not.toContain('<script>alert');
    expect(html.match(/<script/g)).toHaveLength(2);
  });

  it('shortens a long cast and shows one heading', () => {
    const html = render({ cast: 'Một, Hai, Ba, Bốn' });
    expect(html).toContain('Một, Hai, Ba<span class="short">…</span>');
    expect(html).toContain('<span class="full">, Bốn</span>');
    expect(html).toContain('<details class="more">');
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(render({ cast: 'Một, Hai' })).not.toContain(
      '<details class="more">',
    );
  });

  it('labels today in the day picker', () => {
    const html = render({}, [showtime(1, 401, new Date().toISOString())]);
    expect(html).toContain('<span>Hôm nay</span>');
  });

  it('offers presale for an upcoming movie', () => {
    const html = render({ releaseState: 'coming-soon' }, [
      showtime(1, 401, '2030-01-05T03:00:00.000Z'),
    ]);
    expect(html).toContain('Đặt vé trước');
  });

  it('links open shows and keeps closed shows as text', () => {
    const html = render({}, [
      showtime(1, 401, '2027-01-05T03:00:00.000Z', {
        onlineBookingClosed: true,
      }),
      showtime(2, 401, '2027-01-05T06:00:00.000Z'),
    ]);
    expect(html).toContain(`href="/showtimes/${uuid(2)}/seats"`);
    expect(html).not.toContain(`href="/showtimes/${uuid(1)}/seats"`);
    expect(html).toContain('Ngừng bán online');
    expect(html).toContain('href="#showtimes"');
  });

  it('explains a missing schedule and hides the booking button', () => {
    const soon = render({ releaseState: 'coming-soon' });
    expect(soon).toContain('Chưa mở bán. Phim khởi chiếu ngày 15/12/2026.');
    expect(soon).not.toContain('Đặt vé');
    expect(render()).toContain('Phim hiện chưa có suất chiếu.');
  });

  it('works without a poster, director or cast', () => {
    const html = render({ posterUrl: null, backdropUrl: null });
    expect(html).not.toContain('og:image');
    expect(html).not.toContain('Đạo diễn');
    expect(html).not.toContain('Diễn viên');
  });

  it('links back to the web app like the site header', () => {
    const html = render({
      genres: [{ id: uuid(7), name: 'Phim Hài', slug: 'phim-hai' }],
    });
    for (const path of [
      '/',
      '/movies',
      '/showtimes',
      '/lookup',
      '/login',
      '/register',
      `/movies?genre=${uuid(7)}`,
    ]) {
      expect(html).toContain(`href="${path}"`);
    }
  });

  it('selects the first day that still sells tickets', () => {
    const html = render({}, [
      showtime(1, 401, '2030-01-05T03:00:00.000Z', {
        onlineBookingClosed: true,
      }),
      showtime(2, 401, '2030-01-06T03:00:00.000Z'),
      showtime(3, 401, '2030-01-07T03:00:00.000Z'),
    ]);
    const labels = html.match(/<label>.*?<\/label>/g) ?? [];
    expect(labels).toHaveLength(3);
    expect(labels.map((label) => label.includes('checked'))).toEqual([
      false,
      true,
      false,
    ]);
    expect(labels[1]).toContain('<span>CN</span><strong>06/01</strong>');
    expect(html.match(/class="day"/g)).toHaveLength(3);
  });

  it('has no inline style, which the security policy would block', () => {
    const html = render({}, [showtime(1, 401, '2027-01-05T03:00:00.000Z')]);
    expect(html).not.toMatch(/\sstyle="/);
  });

  it('links to the full schedule when the page is truncated', () => {
    const html = render(
      {},
      [showtime(1, 401, '2027-01-05T03:00:00.000Z')],
      140,
    );
    expect(html).toContain('Xem tất cả 140 suất chiếu');
  });

  it('credits TMDB', () => {
    expect(render()).toContain('This product uses the TMDB API');
  });
});

describe('share routes without a database', () => {
  const database = knex({
    client: 'pg',
    connection: 'postgresql://test:test@127.0.0.1:1/none',
  });
  afterAll(() => database.destroy());

  it.each(['/share', '/share/other', '/share/movies/abc', '/share/movies/%E0'])(
    'returns an HTML 404 for %s',
    async (path) => {
      const response = await request(createApp({ database }))
        .get(path)
        .expect(404)
        .expect('Content-Type', /html/)
        .expect('Cache-Control', 'no-store');
      expect(response.text).toContain('name="robots" content="noindex"');
    },
  );

  it('returns an HTML 503 without database details', async () => {
    const response = await request(createApp({ database }))
      .get(`/share/movies/${MOVIE_ID}`)
      .expect(503)
      .expect('Content-Type', /html/)
      .expect('Cache-Control', 'no-store');
    expect(response.text).toContain('Chưa tải được trang phim');
    expect(response.text).not.toMatch(/ECONNREFUSED|127\.0\.0\.1/);
  });

  it('returns an HTML 429 after too many requests', async () => {
    const app = express().use(
      '/share',
      createShareRouter(database, {
        origin: ORIGIN,
        limit: 1,
        windowMs: 60_000,
      }),
    );
    await request(app).get('/share/movies/abc').expect(404);
    const response = await request(app).get('/share/movies/abc').expect(429);
    expect(response.text).toContain('Bạn thử lại sau một phút nhé.');
  });

  it('is documented in OpenAPI', async () => {
    const { body } = await request(createApp({ database })).get(
      '/openapi.json',
    );
    expect(
      Object.keys(body.paths['/share/movies/{movieId}'].get.responses),
    ).toEqual(['200', '404', '429', '503']);
  });
});

describe('Vercel rewrites', () => {
  const { rewrites } = JSON.parse(
    readFileSync('apps/web/vercel.json', 'utf8'),
  ) as {
    rewrites: { source: string; has?: { key: string; value: string }[] }[];
  };
  const crawlerRule = rewrites.find((rule) => rule.has);
  const matches = (agent: string) =>
    new RegExp(`^${crawlerRule?.has?.[0]?.value}$`).test(agent);

  it('puts share rules before the SPA fallback', () => {
    const sources = rewrites.map((rule) => rule.source);
    expect(sources.at(-1)).toBe('/(.*)');
    expect(sources).toContain('/share/:path*');
    expect(crawlerRule?.source).toBe('/movies/:movieId');
  });

  it.each([
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    'WhatsApp/2.23.20.0',
    'TelegramBot (like TwitterBot)',
    'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
  ])('sends the crawler %s to the share page', (agent) => {
    expect(matches(agent)).toBe(true);
  });

  it.each([
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]',
    'Mozilla/5.0 (Linux; Android 15) Chrome/143.0 Mobile Safari/537.36 Zalo android/24120001',
  ])('keeps the reader %s in the SPA', (agent) => {
    expect(matches(agent)).toBe(false);
  });
});

const databaseUrl = process.env.MOVIES_TEST_DATABASE_URL;
const runPgTests = Boolean(databaseUrl) || process.env.REQUIRE_PG_TESTS === '1';

describe.skipIf(!runPgTests)('share page with PostgreSQL', () => {
  const schema = `share_test_${randomUUID().replaceAll('-', '')}`;
  let admin: Knex;
  let database: Knex;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    if (!databaseUrl)
      throw new Error('Set MOVIES_TEST_DATABASE_URL to a test database');
    admin = knex({ client: 'pg', connection: databaseUrl });
    for (const extension of ['unaccent', 'pg_trgm', 'btree_gist']) {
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
    for (const seed of [
      '002_auth_demo.cjs',
      '003_movies_demo.cjs',
      '004_cinemas_demo.cjs',
      '006_showtimes_booking_demo.cjs',
    ]) {
      await database.seed.run({ specific: seed });
    }
    app = createApp({ database });
  }, 30_000);

  afterAll(async () => {
    await database?.destroy();
    await admin?.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
    await admin?.destroy();
  });

  it('renders the same shows as the public schedule API', async () => {
    const { body } = await request(app).get('/api/v1/showtimes?pageSize=100');
    const rows = body.data as ScheduleItem[];
    const target = rows.find((row) => !row.onlineBookingClosed);
    if (!target) throw new Error('Seed must contain an open show');
    const open = rows.filter(
      (row) => row.movieId === target.movieId && !row.onlineBookingClosed,
    );

    const page = await request(app)
      .get(`/share/movies/${target.movieId}?fbclid=abc`)
      .expect(200)
      .expect('Content-Type', /html/)
      .expect('Cache-Control', /s-maxage=10/);
    expect(page.headers['content-security-policy']).toContain(
      "default-src 'none'",
    );
    expect(page.text).toContain('<!doctype html>');
    for (const row of open) {
      expect(page.text).toContain(`href="/showtimes/${row.id}/seats"`);
    }
    expect(page.text.match(/class="time"/g)).toHaveLength(open.length);
  });

  it.each(['draft', 'inactive'])('hides %s movies', async (status) => {
    const row = await database('movies').where({ status: 'active' }).first();
    await database('movies').where({ id: row.id }).update({ status });
    try {
      const page = await request(app)
        .get(`/share/movies/${row.id}`)
        .expect(404)
        .expect('Cache-Control', 'no-store');
      expect(page.text).not.toContain(row.title);
    } finally {
      await database('movies').where({ id: row.id }).update({
        status: 'active',
      });
    }
  });

  it('returns 404 for an unknown movie', async () => {
    await request(app).get(`/share/movies/${randomUUID()}`).expect(404);
  });
});
