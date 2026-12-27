import { createHash } from 'node:crypto';
import { Router, type ErrorRequestHandler } from 'express';
import type { Knex } from 'knex';
import { ZodError } from 'zod';
import {
  adminMovieListQuerySchema,
  genreInputSchema,
  genreParamsSchema,
  movieInputSchema,
  movieListQuerySchema,
  movieParamsSchema,
  movieSuggestQuerySchema,
  movieUpdateSchema,
  seatAvailabilityQuerySchema,
} from '@skycinema/contracts';
import {
  createKnexAuthRepository,
  createRequireCurrentAccess,
  requireAuth,
  requireRole,
  type AuthRepository,
} from '../auth';
import { MovieError } from './movies.helpers';
import { createMovieShowtimesRepository } from './movie-showtimes.repository';
import { createMoviesRepository } from './movies.repository';

const PUBLIC_CACHE = 'public, max-age=0, s-maxage=10, must-revalidate';
const PG_UNIQUE_VIOLATION = '23505';
const PG_FOREIGN_KEY_VIOLATION = '23503';

function toMovieError(error: unknown): MovieError | undefined {
  if (error instanceof MovieError) return error;
  if (error instanceof ZodError) {
    return new MovieError(
      400,
      'VALIDATION_ERROR',
      'Dữ liệu phim không hợp lệ',
      {
        issues: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    );
  }
  if (!(error instanceof Error) || !('code' in error)) return undefined;
  const table = 'table' in error ? error.table : undefined;
  if (error.code === PG_UNIQUE_VIOLATION && table === 'genres') {
    return new MovieError(409, 'GENRE_EXISTS', 'Thể loại này đã có');
  }
  if (error.code === PG_FOREIGN_KEY_VIOLATION && table === 'showtimes') {
    return new MovieError(
      409,
      'MOVIE_HAS_SHOWTIMES',
      'Phim đã có suất chiếu nên không xóa được',
    );
  }
  if (error.code === PG_FOREIGN_KEY_VIOLATION && table === 'movie_genres') {
    return new MovieError(
      409,
      'GENRE_IN_USE',
      'Thể loại đang được gắn cho phim',
    );
  }
  return undefined;
}

const handleMovieError: ErrorRequestHandler = (error, req, res, next) => {
  const failure = toMovieError(error);
  if (!failure) {
    next(error);
    return;
  }
  res.status(failure.status).json({
    error: {
      code: failure.code,
      message: failure.message,
      ...(failure.details ? { details: failure.details } : {}),
    },
    requestId: String(req.id),
  });
};

export function createMoviesRouter(db: Knex) {
  const router = Router();
  const movies = createMoviesRepository(db);
  const showtimes = createMovieShowtimesRepository(db);

  const setPublicCache = (
    res: import('express').Response,
    payload: unknown,
  ) => {
    const body = JSON.stringify(payload);
    const etag = `W/"${createHash('sha1').update(body).digest('base64url')}"`;
    res.setHeader('Cache-Control', PUBLIC_CACHE);
    res.setHeader('ETag', etag);
    if (res.req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.type('application/json').send(body);
  };

  router.get('/movies', async (req, res) => {
    setPublicCache(
      res,
      await movies.listPublic(movieListQuerySchema.parse(req.query)),
    );
  });
  router.get('/movies/featured', async (_req, res) => {
    setPublicCache(res, await movies.listFeatured());
  });
  router.get('/movies/suggestions', async (req, res) => {
    const { q } = movieSuggestQuerySchema.parse(req.query);
    res.json(await movies.suggest(q));
  });
  router.get('/movies/showtime-options', async (_req, res) => {
    setPublicCache(res, await showtimes.options());
  });
  router.get('/movies/seat-availability', async (req, res) => {
    setPublicCache(
      res,
      await showtimes.seatAvailability(
        seatAvailabilityQuerySchema.parse(req.query),
      ),
    );
  });
  router.get('/movies/:movieId', async (req, res) => {
    const { movieId } = movieParamsSchema.parse(req.params);
    res.json({ data: await movies.getPublic(movieId) });
  });
  router.get('/movies/:movieId/related', async (req, res) => {
    const { movieId } = movieParamsSchema.parse(req.params);
    setPublicCache(res, await movies.related(movieId));
  });
  router.get('/genres', async (_req, res) => {
    setPublicCache(res, await movies.listGenres());
  });

  router.use(handleMovieError);
  return router;
}

export function createAdminMoviesRouter(
  db: Knex,
  authRepo?: Pick<AuthRepository, 'findById'>,
) {
  const router = Router();
  const movies = createMoviesRepository(db);
  router.use(
    ['/movies', '/genres'],
    requireAuth,
    requireRole('admin'),
    createRequireCurrentAccess(authRepo ?? createKnexAuthRepository(db)),
  );

  router.get('/movies', async (req, res) => {
    res.json(
      await movies.listAdmin(adminMovieListQuerySchema.parse(req.query)),
    );
  });
  router.post('/movies', async (req, res) => {
    const movie = await movies.create(movieInputSchema.parse(req.body));
    if (!movie) {
      res.status(500).json({
        error: { code: 'CREATE_FAILED', message: 'Không thể tạo phim' },
        requestId: String(req.id),
      });
      return;
    }
    res
      .location(`${req.baseUrl}/movies/${movie.id}`)
      .status(201)
      .json({ data: movie });
  });
  router.get('/movies/:movieId', async (req, res) => {
    const { movieId } = movieParamsSchema.parse(req.params);
    res.json({ data: await movies.getAdmin(movieId) });
  });
  router.patch('/movies/:movieId', async (req, res) => {
    const { movieId } = movieParamsSchema.parse(req.params);
    const input = movieUpdateSchema.parse(req.body);
    res.json({ data: await movies.update(movieId, input) });
  });
  router.delete('/movies/:movieId', async (req, res) => {
    const { movieId } = movieParamsSchema.parse(req.params);
    await movies.remove(movieId);
    res.status(204).end();
  });

  router.get('/genres', async (_req, res) => {
    res.json(await movies.listAdminGenres());
  });
  router.post('/genres', async (req, res) => {
    const { name } = genreInputSchema.parse(req.body);
    const genre = await movies.createGenre(name);
    res
      .location(`${req.baseUrl}/genres/${genre.id}`)
      .status(201)
      .json({ data: genre });
  });
  router.patch('/genres/:genreId', async (req, res) => {
    const { genreId } = genreParamsSchema.parse(req.params);
    const { name } = genreInputSchema.parse(req.body);
    res.json({ data: await movies.renameGenre(genreId, name) });
  });
  router.delete('/genres/:genreId', async (req, res) => {
    const { genreId } = genreParamsSchema.parse(req.params);
    await movies.removeGenre(genreId);
    res.status(204).end();
  });

  router.use(handleMovieError);
  return router;
}
