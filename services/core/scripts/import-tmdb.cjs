require('dotenv').config();
const { z } = require('zod');
const { randomUUID } = require('node:crypto');
const knex = require('knex');

const movieSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  original_title: z.string().max(200),
  overview: z.string(),
  runtime: z.number().int().min(1).max(600),
  release_date: z.iso.date(),
  poster_path: z.string().nullable(),
  backdrop_path: z.string().nullable(),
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

async function importMovie(database, input) {
  const movie = movieSchema.parse(input);
  return database.transaction(async (trx) => {
    const [inserted] = await trx('movies')
      .insert({
        id: randomUUID(),
        tmdb_id: movie.id,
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
    if (!inserted) return 'skipped';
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

async function run() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const ids = [...new Set(args.filter((arg) => arg !== '--apply'))];
  if (
    !ids.length ||
    ids.length > 50 ||
    ids.some((id) => !/^[1-9]d{0,8}$/.test(id))
  ) {
    throw Error(
      'Dùng: npm run movies:import-tmdb -w @skycinema/core -- ID_PHIM [ID_KHAC] [--apply]',
    );
  }
  const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
  if (!token) throw Error('Cần TMDB_READ_ACCESS_TOKEN trong môi trường Core');
  if (apply && !process.env.DATABASE_URL)
    throw Error('Cần DATABASE_URL khi ghi dữ liệu');
  const database = apply ? knex(require('../knexfile.cjs')) : null;
  try {
    for (const id of ids) {
      const response = await fetch(
        'https://api.themoviedb.org/3/movie/' + id + '?language=vi-VN',
        {
          headers: {
            Authorization: 'Bearer ' + token,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(15000),
          redirect: 'error',
        },
      );
      if (!response.ok)
        throw Error('TMDB trả HTTP ' + response.status + ' cho phim ' + id);
      const movie = movieSchema.parse(await response.json());
      if (movie.id !== Number(id)) throw Error('Mã phim trả về không khớp');
      const status = database ? await importMovie(database, movie) : 'preview';
      console.log(
        JSON.stringify({ tmdbId: movie.id, title: movie.title, status }),
      );
    }
  } finally {
    if (database) await database.destroy();
  }
}

module.exports = { importMovie, movieSchema, slugify };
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
