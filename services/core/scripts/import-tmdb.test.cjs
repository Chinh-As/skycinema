const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  extraFields,
  parseArgs,
  getListIds,
  importMovie,
  resolveOverview,
} = require('./import-tmdb.cjs');
const sample = {
  id: 550,
  title: 'Example',
  original_title: 'Example',
  overview: 'Demo',
  runtime: 139,
  release_date: '1999-10-15',
  poster_path: null,
  backdrop_path: null,
  genres: [],
  credits: {
    crew: [
      { name: 'Director A', job: 'Director' },
      { name: 'Writer B', job: 'Writer' },
    ],
    cast: [
      { name: 'Actor B', order: 2 },
      { name: 'Actor A', order: 0 },
    ],
  },
  videos: {
    results: [
      { site: 'YouTube', type: 'Trailer', key: 'abcdefghijk', official: true },
    ],
  },
};
test('credits mapped in billing order with safe trailer URL', () => {
  assert.deepEqual(extraFields(sample), {
    director: 'Director A',
    cast_members: 'Actor A, Actor B',
    trailer_url: 'https://www.youtube.com/watch?v=abcdefghijk',
  });
});
test('missing credits, unsafe keys and teasers stay empty', () => {
  assert.deepEqual(extraFields({}), {
    director: null,
    cast_members: null,
    trailer_url: null,
  });
  assert.equal(
    extraFields({
      videos: {
        results: [
          { site: 'YouTube', type: 'Trailer', key: 'https://evil' },
          { site: 'YouTube', type: 'Teaser', key: 'abcdefghijk' },
        ],
      },
    }).trailer_url,
    null,
  );
});
test('official trailer preferred and names bounded without truncating names', () => {
  const value = extraFields({
    ...sample,
    credits: {
      crew: [{ name: 'x'.repeat(201), job: 'Director' }],
      cast: Array.from({ length: 20 }, (_, order) => ({
        name: 'Person ' + order,
        order,
      })),
    },
    videos: {
      results: [
        { site: 'YouTube', type: 'Trailer', key: '12345678901' },
        {
          site: 'YouTube',
          type: 'Trailer',
          key: 'abcdefghijk',
          official: true,
        },
      ],
    },
  });
  assert.equal(value.director, null);
  assert.equal(value.cast_members.split(', ').length, 10);
  assert.match(value.trailer_url, /abcdefghijk$/);
});
test('CLI rejects ambiguous and invalid inputs', () => {
  assert.equal(parseArgs(['--existing', '--fill-missing']).existing, true);
  assert.deepEqual(parseArgs(['550', '550']).ids, ['550']);
  for (const args of [
    [],
    ['--existing'],
    ['--existing', '--fill-missing', '550'],
    ['--list', 'bad'],
    ['--list', 'upcoming', '--limit', '51'],
    ['--list', 'upcoming', '550'],
  ])
    assert.throws(() => parseArgs(args));
});
test('list pagination respects VN, deduplication, adult filtering and limit', async () => {
  const urls = [];
  const mock = async (url) => {
    urls.push(new URL(url));
    return {
      ok: true,
      json: async () =>
        urls.length === 1
          ? {
              total_pages: 2,
              results: [{ id: 550 }, { id: 550 }, { id: 12, adult: true }],
            }
          : { total_pages: 2, results: [{ id: 42 }, { id: 43 }] },
    };
  };
  assert.deepEqual(await getListIds('now_playing', 2, 'test', mock), [
    '550',
    '42',
  ]);
  assert.equal(urls[0].searchParams.get('region'), 'VN');
  assert.equal(urls[1].searchParams.get('page'), '2');
  await assert.rejects(
    getListIds('upcoming', 10, 'test', async () => ({
      ok: false,
      status: 401,
    })),
    /401/,
  );
});
test(
  'database enrichment preserves manual edits and all other movie fields',
  { skip: !process.env.TMDB_TEST_DATABASE_URL },
  async () => {
    const db = require('knex')({
      client: 'pg',
      connection: process.env.TMDB_TEST_DATABASE_URL,
    });
    try {
      await db.migrate.latest({
        directory: require('node:path').resolve(__dirname, '../migrations'),
      });
      assert.equal(await importMovie(db, sample), 'imported');
      await db('movies').where({ tmdb_id: 550 }).update({
        director: 'Manual director',
        cast_members: null,
        trailer_url: '',
        title: 'Manual title',
        status: 'inactive',
      });
      assert.equal(await importMovie(db, sample, true), 'enriched');
      const row = await db('movies').where({ tmdb_id: 550 }).first();
      assert.equal(row.director, 'Manual director');
      assert.equal(row.title, 'Manual title');
      assert.equal(row.status, 'inactive');
      assert.equal(row.cast_members, 'Actor A, Actor B');
      assert.equal(
        row.trailer_url,
        'https://www.youtube.com/watch?v=abcdefghijk',
      );
      await db('movies')
        .where({ tmdb_id: 550 })
        .update({ description: ' \n\t ' });
      assert.equal(
        await importMovie(
          db,
          { ...sample, overview: 'English fallback' },
          true,
        ),
        'enriched',
      );
      assert.equal(
        (await db('movies').where({ tmdb_id: 550 }).first()).description,
        'English fallback',
      );
      await db('movies')
        .where({ tmdb_id: 550 })
        .update({ description: 'Nội dung admin đã sửa' });
      assert.equal(
        await importMovie(
          db,
          { ...sample, overview: 'Different source' },
          true,
        ),
        'skipped',
      );
      assert.equal(
        (await db('movies').where({ tmdb_id: 550 }).first()).description,
        'Nội dung admin đã sửa',
      );
      assert.equal(await importMovie(db, sample, true), 'skipped');
      assert.equal(await importMovie(db, sample), 'skipped');
    } finally {
      await db.destroy();
    }
  },
);

test('Vietnamese description is kept without requesting English', async () => {
  const result = await resolveOverview(
    { id: 550, overview: '  Mô tả tiếng Việt  ' },
    'test',
    async () => {
      throw Error('Unexpected English request');
    },
  );
  assert.deepEqual(result, { text: 'Mô tả tiếng Việt', language: 'vi-VN' });
});
test('empty Vietnamese description falls back to English and validates movie ID', async () => {
  const urls = [];
  const result = await resolveOverview(
    { id: 550, overview: '  ' },
    'test',
    async (url) => {
      urls.push(new URL(url));
      return {
        ok: true,
        json: async () => ({ id: 550, overview: ' English overview ' }),
      };
    },
  );
  assert.deepEqual(result, { text: 'English overview', language: 'en-US' });
  assert.equal(urls[0].searchParams.get('language'), 'en-US');
  await assert.rejects(
    resolveOverview({ id: 550, overview: '' }, 'test', async () => ({
      ok: true,
      json: async () => ({ id: 42, overview: 'Wrong movie' }),
    })),
    /không khớp/,
  );
});
test('missing both descriptions stays empty and API failure is not treated as missing', async () => {
  assert.deepEqual(
    await resolveOverview({ id: 550, overview: null }, 'test', async () => ({
      ok: true,
      json: async () => ({ id: 550, overview: null }),
    })),
    { text: '', language: null },
  );
  await assert.rejects(
    resolveOverview({ id: 550, overview: '' }, 'test', async () => ({
      ok: false,
      status: 429,
    })),
    /429/,
  );
});

test(
  'bulk activation previews safely and only publishes complete TMDB drafts',
  { skip: !process.env.TMDB_TEST_DATABASE_URL },
  async () => {
    const { randomUUID } = require('node:crypto');
    const { activateMovies } = require('./activate-tmdb.cjs');
    const db = require('knex')({
      client: 'pg',
      connection: process.env.TMDB_TEST_DATABASE_URL,
    });
    try {
      await db.migrate.latest({
        directory: require('node:path').resolve(__dirname, '../migrations'),
      });
      await db.transaction(async (trx) => {
        const genreId = randomUUID();
        await trx('genres').insert({
          id: genreId,
          name: 'Activation test',
          slug: 'activation-test',
        });
        const entries = [
          { tmdb_id: 900001, status: 'draft', description: 'Ready' },
          { tmdb_id: 900002, status: 'draft', description: '   ' },
          { tmdb_id: 900003, status: 'inactive', description: 'Inactive' },
          { tmdb_id: 900004, status: 'active', description: 'Already live' },
          { tmdb_id: null, status: 'draft', description: 'Demo movie' },
          { tmdb_id: 900005, status: 'draft', description: 'No genre' },
        ].map((value) => ({
          id: randomUUID(),
          title: 'Activation test',
          duration_minutes: 90,
          release_date: '2026-12-25',
          age_rating: 'T18',
          ...value,
        }));
        await trx('movies').insert(entries);
        await trx('movie_genres').insert(
          entries
            .slice(0, 5)
            .map((row) => ({ movie_id: row.id, genre_id: genreId })),
        );
        const preview = await activateMovies(trx);
        assert.equal(
          preview.movies.some((row) => row.tmdb_id === 900001),
          true,
        );
        assert.equal(
          (await trx('movies').where({ id: entries[0].id }).first()).status,
          'draft',
        );
        await activateMovies(trx, true);
        const rows = await trx('movies').whereIn(
          'id',
          entries.map((row) => row.id),
        );
        const status = (id) => rows.find((row) => row.id === id).status;
        assert.equal(status(entries[0].id), 'active');
        for (const index of [1, 2, 3, 4, 5])
          assert.equal(status(entries[index].id), entries[index].status);
      });
    } finally {
      await db.destroy();
    }
  },
);
