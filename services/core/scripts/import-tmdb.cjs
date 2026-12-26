require('dotenv').config();
const { z } = require('zod');
const { randomUUID } = require('node:crypto');
const knex = require('knex');

const movieSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  original_title: z.string().max(200),
  overview: z
    .string()
    .nullish()
    .transform((value) => value?.trim() || ''),
  runtime: z.number().int().min(1).max(600),
  release_date: z.iso.date(),
  poster_path: z.string().nullable(),
  backdrop_path: z.string().nullable(),
  credits: z
    .object({
      crew: z
        .array(z.object({ name: z.string(), job: z.string() }))
        .default([]),
      cast: z
        .array(z.object({ name: z.string(), order: z.number().optional() }))
        .default([]),
    })
    .optional(),
  videos: z
    .object({
      results: z.array(
        z.object({
          site: z.string(),
          type: z.string(),
          key: z.string(),
          official: z.boolean().optional(),
        }),
      ),
    })
    .optional(),
  genres: z.array(
    z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(50),
    }),
  ),
});

function slugify(name) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

function extraFields(movie) {
  const joinNames = (names, max) => {
    let result = '';
    for (const name of [
      ...new Set(names.map((name) => name.trim()).filter(Boolean)),
    ]) {
      const next = result ? result + ', ' + name : name;
      if (next.length > max) break;
      result = next;
    }
    return result || null;
  };
  const trailers = (movie.videos?.results || []).filter(
    (video) =>
      video.site === 'YouTube' &&
      video.type === 'Trailer' &&
      /^[A-Za-z0-9_-]{11}$/.test(video.key),
  );
  const trailer = trailers.find((video) => video.official) || trailers[0];
  return {
    director: joinNames(
      (movie.credits?.crew || [])
        .filter((person) => person.job === 'Director')
        .map((person) => person.name),
      200,
    ),
    cast_members: joinNames(
      [...(movie.credits?.cast || [])]
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
        .slice(0, 10)
        .map((person) => person.name),
      500,
    ),
    trailer_url: trailer
      ? 'https://www.youtube.com/watch?v=' + trailer.key
      : null,
  };
}

async function importMovie(database, input, fillMissing = false) {
  const movie = movieSchema.parse(input);
  return database.transaction(async (trx) => {
    const [inserted] = await trx('movies')
      .insert({
        id: randomUUID(),
        tmdb_id: movie.id,
        ...extraFields(movie),
        title: movie.title,
        original_title: movie.original_title,
        description: movie.overview,
        duration_minutes: movie.runtime,
        release_date: movie.release_date,
        age_rating: 'T18',
        status: 'draft',
        poster_url: movie.poster_path
          ? 'https://image.tmdb.org/t/p/w500' + movie.poster_path
          : null,
        backdrop_url: movie.backdrop_path
          ? 'https://image.tmdb.org/t/p/w1280' + movie.backdrop_path
          : null,
      })
      .onConflict('tmdb_id')
      .ignore()
      .returning('id');
    if (!inserted) {
      if (!fillMissing) return 'skipped';
      let changed = false;
      for (const [column, value] of Object.entries({
        ...extraFields(movie),
        description: movie.overview,
      })) {
        if (!value) continue;
        const count = await trx('movies')
          .where({ tmdb_id: movie.id })
          .where((query) => {
            if (column === 'description') {
              query.whereRaw("coalesce(??, '') ~ '^[[:space:]]*$'", [column]);
            } else {
              query.whereNull(column).orWhere(column, '');
            }
          })
          .update({ [column]: value, updated_at: trx.fn.now() });
        changed = changed || count > 0;
      }
      return changed ? 'enriched' : 'skipped';
    }
    for (const genre of movie.genres) {
      const slug = slugify(genre.name) || 'tmdb-' + genre.id;
      await trx('genres')
        .insert({ id: randomUUID(), name: genre.name, slug })
        .onConflict()
        .ignore();
      const stored = await trx('genres')
        .where({ slug })
        .orWhereRaw('lower(name)=lower(?)', [genre.name])
        .first('id');
      if (!stored) throw Error('Không ánh xạ được thể loại');
      await trx('movie_genres')
        .insert({ movie_id: inserted.id, genre_id: stored.id })
        .onConflict()
        .ignore();
    }
    return 'imported';
  });
}

function parseArgs(args) {
  const options = {
    apply: false,
    fillMissing: false,
    existing: false,
    ids: [],
    list: null,
    limit: 20,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--apply') options.apply = true;
    else if (arg === '--fill-missing') options.fillMissing = true;
    else if (arg === '--existing') options.existing = true;
    else if (arg === '--list') options.list = args[++i];
    else if (arg === '--limit') {
      const value = args[++i];
      if (!/^[1-9][0-9]?$/.test(value || ''))
        throw Error('Limit phải từ 1 đến 50');
      options.limit = Number(value);
    } else if (/^[1-9][0-9]{0,8}$/.test(arg)) options.ids.push(arg);
    else throw Error('Tham số không hợp lệ');
  }
  options.ids = [...new Set(options.ids)];
  if (
    (options.existing &&
      (options.list || options.ids.length || !options.fillMissing)) ||
    options.limit > 50 ||
    options.ids.length > 50 ||
    (options.list !== null &&
      !['now_playing', 'upcoming'].includes(options.list)) ||
    (options.list && options.ids.length) ||
    (!options.list && !options.ids.length && !options.existing)
  ) {
    throw Error(
      'Dùng ID_PHIM hoặc --list now_playing|upcoming [--limit 20] [--apply]',
    );
  }
  return options;
}

async function fetchTmdb(path, token, params = {}, fetcher = fetch) {
  const url = new URL('https://api.themoviedb.org/3/movie/' + path);
  url.search = new URLSearchParams({ language: 'vi-VN', ...params });
  const response = await fetcher(url.toString(), {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  if (!response.ok) throw Error('TMDB trả HTTP ' + response.status);
  return response.json();
}

async function resolveOverview(movie, token, fetcher = fetch) {
  const vietnamese = movie.overview?.trim();
  if (vietnamese) return { text: vietnamese, language: 'vi-VN' };
  const english = z
    .object({
      id: z.number().int().positive(),
      overview: z.string().nullish(),
    })
    .parse(
      await fetchTmdb(String(movie.id), token, { language: 'en-US' }, fetcher),
    );
  if (english.id !== movie.id)
    throw Error('Mã phim mô tả tiếng Anh không khớp');
  const text = english.overview?.trim() || '';
  return { text, language: text ? 'en-US' : null };
}

async function getListIds(list, limit, token, fetcher = fetch) {
  const ids = new Set();
  for (let page = 1; page <= 10 && ids.size < limit; page++) {
    const data = z
      .object({
        total_pages: z.number().int().nonnegative(),
        results: z.array(
          z.object({
            id: z.number().int().positive(),
            adult: z.boolean().optional(),
          }),
        ),
      })
      .parse(
        await fetchTmdb(
          list,
          token,
          { region: 'VN', page: String(page) },
          fetcher,
        ),
      );
    for (const movie of data.results) {
      if (!movie.adult && ids.size < limit) ids.add(String(movie.id));
    }
    if (!data.results.length || page >= data.total_pages) break;
  }
  return [...ids];
}

async function run() {
  const options = parseArgs(process.argv.slice(2));
  const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
  if (!token) throw Error('Cần TMDB_READ_ACCESS_TOKEN trong môi trường Core');
  if ((options.apply || options.existing) && !process.env.DATABASE_URL)
    throw Error('Cần DATABASE_URL khi ghi dữ liệu');
  const database =
    options.apply || options.existing ? knex(require('../knexfile.cjs')) : null;
  const counts = {
    preview: 0,
    imported: 0,
    enriched: 0,
    skipped: 0,
    invalid: 0,
  };
  try {
    const ids = options.existing
      ? (
          await database('movies')
            .whereNotNull('tmdb_id')
            .orderBy('tmdb_id')
            .limit(options.limit)
            .pluck('tmdb_id')
        ).map(String)
      : options.list
        ? await getListIds(options.list, options.limit, token)
        : options.ids;
    let missingDescriptions = 0;
    for (const id of ids) {
      const raw = await fetchTmdb(id, token, {
        append_to_response: 'credits,videos',
      });
      const parsed = movieSchema.safeParse(raw);
      if (!parsed.success) {
        if (!options.list && !options.existing) throw parsed.error;
        counts.invalid++;
        console.log(
          JSON.stringify({
            tmdbId: Number(id),
            status: 'invalid',
            reason: 'Thiếu ngày phát hành, thời lượng hoặc metadata hợp lệ',
          }),
        );
        continue;
      }
      const movie = parsed.data;
      if (movie.id !== Number(id)) throw Error('Mã phim trả về không khớp');
      const overview = await resolveOverview(movie, token);
      movie.overview = overview.text;
      if (!overview.text) missingDescriptions++;
      if (!extraFields(movie).trailer_url) {
        movie.videos = movieSchema.shape.videos.parse(
          await fetchTmdb(id + '/videos', token, { language: 'en-US' }),
        );
      }
      if (movie.id !== Number(id)) throw Error('Mã phim trả về không khớp');
      const status = options.apply
        ? await importMovie(database, movie, options.fillMissing)
        : 'preview';
      counts[status]++;
      console.log(
        JSON.stringify({
          tmdbId: movie.id,
          title: movie.title,
          releaseDate: movie.release_date,
          descriptionLanguage: overview.language,
          descriptionMissing: !overview.text,
          ...extraFields(movie),
          status,
        }),
      );
    }
    console.log(
      JSON.stringify({
        summary: counts,
        missingDescriptions,
        requested: ids.length,
        region: options.list ? 'VN' : undefined,
      }),
    );
  } finally {
    if (database) await database.destroy();
  }
}

module.exports = {
  importMovie,
  extraFields,
  movieSchema,
  slugify,
  parseArgs,
  fetchTmdb,
  getListIds,
  resolveOverview,
};
if (require.main === module) {
  run().catch((error) => {
    console.error(
      error instanceof z.ZodError
        ? 'Dữ liệu TMDB thiếu hoặc không hợp lệ. Hãy chọn phim có ngày phát hành và thời lượng đầy đủ.'
        : error.message,
    );
    process.exitCode = 1;
  });
}
