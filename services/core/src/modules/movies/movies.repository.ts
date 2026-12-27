import type { Knex } from 'knex';
import {
  MAX_CINEMA_UNIT_PRICE,
  MOVIE_SUGGESTION_LIMIT,
  RELATED_MOVIE_LIMIT,
  TIME_SLOT_HOURS,
  type AdminGenreDto,
  type AdminMovieDto,
  type AdminMovieListQuery,
  type GenreDto,
  type MovieDto,
  type MovieInput,
  type MovieListQuery,
  type MovieUpdate,
  type NextShowtimeDto,
} from '@skycinema/contracts';
import { ONLINE_SALES_CUTOFF_MS } from '../bookings/bookings.repository';
import {
  ADMIN_ORDER_BY,
  escapeLike,
  MovieError,
  ORDER_BY,
  resolveSort,
  slugify,
  TODAY_VN,
  VN_TIME_ZONE,
} from './movies.helpers';

interface MovieRow {
  id: string;
  title: string;
  original_title: string | null;
  description: string;
  duration_minutes: number;
  release_date: string;
  age_rating: MovieDto['ageRating'];
  status: MovieDto['status'];
  release_state: MovieDto['releaseState'];
  poster_url: string | null;
  backdrop_url: string | null;
  trailer_url: string | null;
  director: string | null;
  cast_members: string | null;
  featured_rank: number | null;
  created_at: Date;
  updated_at: Date;
  showtime_count?: string | number;
  upcoming_showtime_count?: string;
  upcoming_booking_count?: string;
}

type ShowtimeFilters = Partial<
  Pick<MovieListQuery, 'cinemaId' | 'date' | 'format' | 'timeSlot'>
>;

const FEATURED_FALLBACK_LIMIT = 7;
const PEOPLE_SEARCH_MIN_LENGTH = 3;

const MOVIE_COLUMNS: Record<keyof MovieInput, string> = {
  title: 'title',
  originalTitle: 'original_title',
  description: 'description',
  durationMinutes: 'duration_minutes',
  releaseDate: 'release_date',
  ageRating: 'age_rating',
  status: 'status',
  genreIds: '',
  director: 'director',
  cast: 'cast_members',
  posterUrl: 'poster_url',
  backdropUrl: 'backdrop_url',
  trailerUrl: 'trailer_url',
  featuredRank: 'featured_rank',
};

function selectMovies(db: Knex) {
  return db('movies as m').select(
    'm.*',
    db.raw(`to_char(m.release_date, 'YYYY-MM-DD') as release_date`),
    db.raw(
      `CASE WHEN m.release_date <= ${TODAY_VN} THEN 'now-showing' ELSE 'coming-soon' END as release_state`,
    ),
  );
}

const TITLE_MATCH = `m.search_text LIKE '%' || lower(immutable_unaccent(?)) || '%'`;
const TITLE_PREFIX = `m.search_text LIKE lower(immutable_unaccent(?)) || '%'`;
const PEOPLE_MATCH = `lower(immutable_unaccent(' ' || concat_ws(', ', m.director, m.cast_members)))
  LIKE '% ' || lower(immutable_unaccent(?)) || '%'`;

function whereTitle(query: Knex.QueryBuilder, q: string | undefined) {
  if (q) query.whereRaw(TITLE_MATCH, [escapeLike(q)]);
}

function whereTitleOrPeople(query: Knex.QueryBuilder, q: string | undefined) {
  if (!q) return;
  if (q.length < PEOPLE_SEARCH_MIN_LENGTH) {
    whereTitle(query, q);
    return;
  }
  const term = escapeLike(q);
  query.whereRaw(`(${TITLE_MATCH} OR ${PEOPLE_MATCH})`, [term, term]);
}

function whereGenre(
  db: Knex,
  query: Knex.QueryBuilder,
  genreIds: readonly string[] = [],
) {
  if (genreIds.length === 0) return;
  query.whereExists(
    db('movie_genres as mg')
      .select(db.raw('1'))
      .whereRaw('mg.movie_id = m.id')
      .whereIn('mg.genre_id', genreIds),
  );
}

function unpricedSeats(db: Knex) {
  return db('seats as seat')
    .leftJoin('price_rules as p', (join) => {
      join.on('p.showtime_id', 's.id').andOn('p.seat_type', 'seat.seat_type');
    })
    .select(db.raw('1'))
    .whereRaw('seat.room_id = s.room_id')
    .whereRaw('(p.price_vnd IS NULL OR p.price_vnd NOT BETWEEN 1 AND ?)', [
      MAX_CINEMA_UNIT_PRICE,
    ]);
}

function availableSeats(db: Knex) {
  return db('seats as seat')
    .select(db.raw('1'))
    .whereRaw('seat.room_id = s.room_id AND seat.is_available');
}

function unsoldSeats(db: Knex) {
  return availableSeats(db).whereNotExists(
    db('booking_seats as bs')
      .join('bookings as b', 'b.id', 'bs.booking_id')
      .select(db.raw('1'))
      .where({ 'bs.is_active': true, 'b.status': 'confirmed' })
      .whereRaw('bs.showtime_id = s.id::text AND bs.seat_id = seat.id::text'),
  );
}

export function openShowtimes(
  db: Knex,
  { cinemaId, date, format, timeSlot }: ShowtimeFilters = {},
  cutoffMs = ONLINE_SALES_CUTOFF_MS,
) {
  const local = `(s.starts_at AT TIME ZONE '${VN_TIME_ZONE}')`;
  const showtimes = db('showtimes as s')
    .join('rooms as r', 'r.id', 's.room_id')
    .join('cinemas as c', 'c.id', 'r.cinema_id')
    .where({
      's.status': 'on_sale',
      'r.is_active': true,
      'c.is_active': true,
    })
    .whereRaw("s.starts_at > now() + ? * interval '1 millisecond'", [cutoffMs])
    .whereExists(availableSeats(db))
    .whereNotExists(unpricedSeats(db));
  if (cinemaId) showtimes.andWhere('r.cinema_id', cinemaId);
  if (date) showtimes.andWhereRaw(`${local}::date = ?::date`, [date]);
  if (format) showtimes.andWhere('s.format', format);
  if (timeSlot) {
    const [from, to] = TIME_SLOT_HOURS[timeSlot];
    showtimes.andWhereRaw(`extract(hour from ${local}) >= ?`, [from]);
    showtimes.andWhereRaw(`extract(hour from ${local}) < ?`, [to]);
  }
  return showtimes;
}

function showtimesOfMovie(db: Knex, filters?: ShowtimeFilters) {
  return openShowtimes(db, filters)
    .select(db.raw('1'))
    .whereRaw('s.movie_id = m.id');
}

function whereShowing(
  db: Knex,
  query: Knex.QueryBuilder,
  filters: ShowtimeFilters,
) {
  const { cinemaId, date, format, timeSlot } = filters;
  if (!cinemaId && !date && !format && !timeSlot) return;
  query.whereExists(showtimesOfMovie(db, filters));
}

function orderByShowing(db: Knex, query: Knex.QueryBuilder) {
  query.orderByRaw('EXISTS ? DESC', [showtimesOfMovie(db)]);
}

function orderByNextShowtime(
  db: Knex,
  query: Knex.QueryBuilder,
  filters: ShowtimeFilters,
) {
  query.orderByRaw('? ASC NULLS LAST', [
    openShowtimes(db, filters)
      .select('s.starts_at')
      .whereRaw('s.movie_id = m.id')
      .orderByRaw('EXISTS ? DESC, s.starts_at', [unsoldSeats(db)])
      .limit(1),
  ]);
}

async function loadNextShowtimes(
  db: Knex,
  movieIds: string[],
  filters?: ShowtimeFilters,
) {
  if (movieIds.length === 0) return new Map<string, NextShowtimeDto>();
  const rows = await openShowtimes(db, filters)
    .whereIn('s.movie_id', movieIds)
    .distinctOn('s.movie_id')
    .orderByRaw('s.movie_id, EXISTS ? DESC, s.starts_at, s.id', [
      unsoldSeats(db),
    ])
    .select<
      { movie_id: string; id: string; starts_at: Date; cinema_name: string }[]
    >('s.movie_id', 's.id', 's.starts_at', 'c.name as cinema_name');
  return new Map(
    rows.map((row) => [
      row.movie_id,
      {
        id: row.id,
        startsAtIso: row.starts_at.toISOString(),
        cinemaName: row.cinema_name,
      },
    ]),
  );
}

async function loadGenres(db: Knex, movieIds: string[]) {
  const byMovie = new Map<string, GenreDto[]>();
  if (movieIds.length === 0) return byMovie;
  const rows = await db('movie_genres as mg')
    .join('genres as g', 'g.id', 'mg.genre_id')
    .whereIn('mg.movie_id', movieIds)
    .orderBy('g.name')
    .select<{ movie_id: string; id: string; name: string; slug: string }[]>(
      'mg.movie_id',
      'g.id',
      'g.name',
      'g.slug',
    );
  for (const { movie_id, ...genre } of rows) {
    byMovie.set(movie_id, [...(byMovie.get(movie_id) ?? []), genre]);
  }
  return byMovie;
}

function toMovie(row: MovieRow, genres: GenreDto[]): MovieDto {
  return {
    id: row.id,
    title: row.title,
    originalTitle: row.original_title,
    description: row.description,
    durationMinutes: row.duration_minutes,
    releaseDate: row.release_date,
    ageRating: row.age_rating,
    status: row.status,
    releaseState: row.release_state,
    posterUrl: row.poster_url,
    backdropUrl: row.backdrop_url,
    trailerUrl: row.trailer_url,
    director: row.director,
    cast: row.cast_members,
    featuredRank: row.featured_rank,
    genres,
  };
}

function toAdminMovie(row: MovieRow, genres: GenreDto[]): AdminMovieDto {
  return {
    ...toMovie(row, genres),
    showtimeCount: Number(row.showtime_count ?? 0),
    upcomingShowtimeCount: Number(row.upcoming_showtime_count ?? 0),
    upcomingBookingCount: Number(row.upcoming_booking_count ?? 0),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

async function withGenres<T>(
  db: Knex,
  rows: MovieRow[],
  toDto: (row: MovieRow, genres: GenreDto[]) => T,
) {
  const genres = await loadGenres(
    db,
    rows.map((row) => row.id),
  );
  return rows.map((row) => toDto(row, genres.get(row.id) ?? []));
}

async function withNextShowtimes(
  db: Knex,
  rows: MovieRow[],
  filters?: ShowtimeFilters,
): Promise<MovieDto[]> {
  const [movies, showtimes] = await Promise.all([
    withGenres(db, rows, toMovie),
    loadNextShowtimes(
      db,
      rows.map((row) => row.id),
      filters,
    ),
  ]);
  return movies.map((movie) => ({
    ...movie,
    nextShowtime: showtimes.get(movie.id) ?? null,
  }));
}

async function paginate(
  query: Knex.QueryBuilder,
  page: number,
  pageSize: number,
) {
  const count = await query
    .clone()
    .clearSelect()
    .clearOrder()
    .count<{ total: string }[]>({ total: '*' });
  const rows: MovieRow[] = await query
    .offset((page - 1) * pageSize)
    .limit(pageSize);
  return {
    rows,
    pagination: { page, pageSize, total: Number(count[0]?.total ?? 0) },
  };
}

function toColumns(input: MovieUpdate) {
  const row: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    const column = MOVIE_COLUMNS[key as keyof MovieInput];
    if (column) row[column] = value;
  }
  return row;
}

async function assertGenresExist(trx: Knex, genreIds: string[]) {
  const rows = await trx('genres')
    .whereIn('id', genreIds)
    .count<{ total: string }[]>({ total: '*' });
  const total = rows[0]?.total ?? '0';
  if (Number(total) !== genreIds.length) {
    throw new MovieError(400, 'GENRE_NOT_FOUND', 'Có thể loại không tồn tại');
  }
}

async function replaceGenres(trx: Knex, movieId: string, genreIds: string[]) {
  await assertGenresExist(trx, genreIds);
  await trx('movie_genres').where({ movie_id: movieId }).delete();
  await trx('movie_genres').insert(
    genreIds.map((genreId) => ({ movie_id: movieId, genre_id: genreId })),
  );
}

function showtimeCount(db: Knex) {
  return db('showtimes as s')
    .count('*')
    .whereRaw('s.movie_id = m.id')
    .as('showtime_count');
}

function upcomingShowtimes(db: Knex) {
  return db('showtimes as s')
    .whereRaw('s.movie_id = m.id AND s.starts_at > now()')
    .andWhere('s.status', 'on_sale');
}

function adminCounts(db: Knex) {
  return [
    showtimeCount(db),
    upcomingShowtimes(db).count('*').as('upcoming_showtime_count'),
    upcomingShowtimes(db)
      .joinRaw('JOIN bookings AS b ON b.showtime_id = s.id::text')
      .andWhere('b.status', 'confirmed')
      .count('*')
      .as('upcoming_booking_count'),
  ];
}

function whereCondition(
  db: Knex,
  query: Knex.QueryBuilder,
  condition: AdminMovieListQuery['condition'],
) {
  switch (condition) {
    case 'now-showing':
      query.whereRaw(`m.release_date <= ${TODAY_VN}`);
      break;
    case 'coming-soon':
      query.whereRaw(`m.release_date > ${TODAY_VN}`);
      break;
    case 'no-showtimes':
      query.whereNotExists(upcomingShowtimes(db).select(db.raw('1')));
      break;
    case 'featured':
      query.whereNotNull('m.featured_rank');
      break;
    case 'missing-media':
      query.whereRaw('(m.poster_url IS NULL OR m.trailer_url IS NULL)');
      break;
  }
}

async function assertReleaseBeforeShowtimes(
  trx: Knex,
  movieId: string,
  releaseDate: string,
) {
  const row = await trx('showtimes')
    .where({ movie_id: movieId })
    .whereNot({ status: 'cancelled' })
    .first<{ first_date: string | null }>(
      trx.raw(
        `to_char(min(starts_at AT TIME ZONE '${VN_TIME_ZONE}'), 'YYYY-MM-DD') as first_date`,
      ),
    );
  const firstDate = row?.first_date;
  if (!firstDate || releaseDate <= firstDate) return;
  const shown = firstDate.split('-').reverse().join('/');
  throw new MovieError(
    409,
    'RELEASE_AFTER_SHOWTIME',
    `Phim đã có suất chiếu từ ${shown}. Chọn ngày khởi chiếu không muộn hơn ngày này.`,
    { firstShowtimeDate: firstDate },
  );
}

export function createMoviesRepository(db: Knex) {
  async function getAdminMovie(movieId: string, database: Knex = db) {
    const row: MovieRow | undefined = await selectMovies(database)
      .select(adminCounts(database))
      .where('m.id', movieId)
      .first();
    if (!row)
      throw new MovieError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
    const [movie] = await withGenres(database, [row], toAdminMovie);
    return movie;
  }

  return {
    async listPublic(query: MovieListQuery) {
      const base = selectMovies(db).where('m.status', 'active');
      base.whereRaw(
        query.releaseState === 'now-showing'
          ? `m.release_date <= ${TODAY_VN}`
          : `m.release_date > ${TODAY_VN}`,
      );
      whereTitleOrPeople(base, query.q);
      whereGenre(db, base, query.genreId);
      whereShowing(db, base, query);
      if (query.q && (!query.sort || query.sort === 'nextShowtime')) {
        base.orderByRaw(`(${TITLE_MATCH}) DESC`, [escapeLike(query.q)]);
      }
      if (!query.sort && query.releaseState === 'now-showing') {
        orderByShowing(db, base);
      }
      if (query.sort === 'nextShowtime') orderByNextShowtime(db, base, query);
      base.orderByRaw(`${ORDER_BY[resolveSort(query)]}, m.id ASC`);
      const { rows, pagination } = await paginate(
        base,
        query.page,
        query.pageSize,
      );
      return { data: await withNextShowtimes(db, rows, query), pagination };
    },

    async listFeatured() {
      const rows: MovieRow[] = await selectMovies(db)
        .where('m.status', 'active')
        .whereNotNull('m.featured_rank')
        .orderByRaw(`${ORDER_BY.featured}, m.id ASC`);
      if (rows.length > 0) return { data: await withNextShowtimes(db, rows) };
      const nowShowing: MovieRow[] = await selectMovies(db)
        .where('m.status', 'active')
        .whereRaw(`m.release_date <= ${TODAY_VN}`)
        .modify((query) => orderByShowing(db, query))
        .orderByRaw(
          `(m.poster_url IS NOT NULL) DESC, ${ORDER_BY['-releaseDate']}, m.id ASC`,
        )
        .limit(FEATURED_FALLBACK_LIMIT);
      return { data: await withNextShowtimes(db, nowShowing) };
    },

    async suggest(q: string) {
      const rows: MovieRow[] = await selectMovies(db)
        .where('m.status', 'active')
        .modify((query) => whereTitleOrPeople(query, q))
        .orderByRaw(
          `(${TITLE_PREFIX}) DESC, (${TITLE_MATCH}) DESC, m.title ASC`,
          [escapeLike(q), escapeLike(q)],
        )
        .limit(MOVIE_SUGGESTION_LIMIT);
      return { data: await withGenres(db, rows, toMovie) };
    },

    async getPublic(movieId: string) {
      const row: MovieRow | undefined = await selectMovies(db)
        .where({ 'm.id': movieId, 'm.status': 'active' })
        .first();
      if (!row)
        throw new MovieError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      const [movie] = await withNextShowtimes(db, [row]);
      return movie;
    },

    async related(movieId: string) {
      const source = await db('movies')
        .where({ id: movieId, status: 'active' })
        .first('id');
      if (!source)
        throw new MovieError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      const sharedGenres = db('movie_genres as other')
        .join('movie_genres as own', 'own.genre_id', 'other.genre_id')
        .where('own.movie_id', movieId)
        .whereNot('other.movie_id', movieId)
        .groupBy('other.movie_id')
        .select('other.movie_id')
        .count('* as total')
        .as('shared');
      const rows: MovieRow[] = await selectMovies(db)
        .join(sharedGenres, 'shared.movie_id', 'm.id')
        .where('m.status', 'active')
        .modify((query) => orderByShowing(db, query))
        .orderByRaw(`shared.total DESC, ${ORDER_BY['-releaseDate']}, m.id ASC`)
        .limit(RELATED_MOVIE_LIMIT);
      return { data: await withNextShowtimes(db, rows) };
    },

    async listGenres() {
      const data: GenreDto[] = await db('genres')
        .select('id', 'name', 'slug')
        .orderBy('name');
      return { data };
    },

    async listAdmin(query: AdminMovieListQuery) {
      const base = selectMovies(db).select(adminCounts(db));
      whereTitle(base, query.q);
      whereGenre(db, base, query.genreId ? [query.genreId] : []);
      if (query.status) base.where('m.status', query.status);
      whereCondition(db, base, query.condition);
      base.orderByRaw(`${ADMIN_ORDER_BY[query.sort]}, m.id ASC`);
      const { rows, pagination } = await paginate(
        base,
        query.page,
        query.pageSize,
      );
      return { data: await withGenres(db, rows, toAdminMovie), pagination };
    },

    getAdmin: (movieId: string) => getAdminMovie(movieId),

    create(input: MovieInput) {
      return db.transaction(async (trx) => {
        const [{ id }] = await trx('movies')
          .insert(toColumns(input))
          .returning('id');
        await replaceGenres(trx, id, input.genreIds);
        return getAdminMovie(id, trx);
      });
    },

    update(movieId: string, input: MovieUpdate) {
      return db.transaction(async (trx) => {
        const current = await trx('movies')
          .where({ id: movieId })
          .forNoKeyUpdate()
          .first<{ release_date: string } | undefined>(
            trx.raw(`to_char(release_date, 'YYYY-MM-DD') as release_date`),
          );
        if (!current) {
          throw new MovieError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
        }
        if (input.releaseDate && input.releaseDate > current.release_date) {
          await assertReleaseBeforeShowtimes(trx, movieId, input.releaseDate);
        }
        await trx('movies')
          .where({ id: movieId })
          .update({ ...toColumns(input), updated_at: trx.fn.now() });
        if (input.genreIds) await replaceGenres(trx, movieId, input.genreIds);
        return getAdminMovie(movieId, trx);
      });
    },

    async remove(movieId: string) {
      const movie = await getAdminMovie(movieId);
      if (!movie) {
        throw new MovieError(404, 'MOVIE_NOT_FOUND', 'Không tìm thấy phim');
      }
      if (movie.showtimeCount > 0) {
        throw new MovieError(
          409,
          'MOVIE_HAS_SHOWTIMES',
          'Phim đã có suất chiếu nên không xóa được. Hãy chuyển sang "Ngừng hoạt động".',
          { showtimeCount: movie.showtimeCount },
        );
      }
      await db('movies').where({ id: movieId }).delete();
    },

    async listAdminGenres() {
      const data: AdminGenreDto[] = (
        await db('genres as g')
          .leftJoin('movie_genres as mg', 'mg.genre_id', 'g.id')
          .groupBy('g.id')
          .orderBy('g.name')
          .select(
            'g.id',
            'g.name',
            'g.slug',
            db.raw('count(mg.movie_id) as "movieCount"'),
          )
      ).map((row) => ({ ...row, movieCount: Number(row.movieCount) }));
      return { data };
    },

    async createGenre(name: string) {
      const [genre] = await db('genres')
        .insert({ name, slug: slugify(name) })
        .returning(['id', 'name', 'slug']);
      return { ...genre, movieCount: 0 } as AdminGenreDto;
    },

    async renameGenre(genreId: string, name: string) {
      const [genre] = await db('genres')
        .where({ id: genreId })
        .update({ name, slug: slugify(name), updated_at: db.fn.now() })
        .returning(['id', 'name', 'slug']);
      if (!genre)
        throw new MovieError(404, 'GENRE_NOT_FOUND', 'Không tìm thấy thể loại');
      const countRows = await db('movie_genres')
        .where({ genre_id: genreId })
        .count<{ total: string }[]>({ total: '*' });
      const total = countRows[0]?.total ?? '0';
      return { ...genre, movieCount: Number(total) } as AdminGenreDto;
    },

    async removeGenre(genreId: string) {
      const genre = await db('genres').where({ id: genreId }).first('id');
      if (!genre)
        throw new MovieError(404, 'GENRE_NOT_FOUND', 'Không tìm thấy thể loại');
      const countRows = await db('movie_genres')
        .where({ genre_id: genreId })
        .count<{ total: string }[]>({ total: '*' });
      const total = countRows[0]?.total ?? '0';
      if (Number(total) > 0) {
        throw new MovieError(
          409,
          'GENRE_IN_USE',
          `Thể loại đang có ${total} phim nên không xóa được`,
          { movieCount: Number(total) },
        );
      }
      await db('genres').where({ id: genreId }).delete();
    },
  };
}

export type MoviesRepository = ReturnType<typeof createMoviesRepository>;
