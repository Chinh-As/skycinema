import { createHash } from 'node:crypto';
import { Router, type ErrorRequestHandler, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Knex } from 'knex';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { movieParamsSchema } from '@skycinema/contracts';
import { listScreenings } from '../cinemas/scheduling.repository';
import { MovieError } from '../movies/movies.helpers';
import { createMoviesRepository } from '../movies/movies.repository';
import { MovieSharePage, ShareErrorPage } from './movie-share-page';
import { SHARE_STYLES } from './share-styles';

const SHOWTIMES_MAX = 100;
const PUBLIC_CACHE = 'public, max-age=0, s-maxage=10, must-revalidate';
const STYLE_HASH = createHash('sha256').update(SHARE_STYLES).digest('base64');
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "img-src 'self' https:",
  "font-src 'self'",
  "script-src 'self'",
  `style-src 'sha256-${STYLE_HASH}'`,
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

function sendPage(res: Response, status: number, page: ReactElement) {
  res
    .status(status)
    .set('Content-Security-Policy', CONTENT_SECURITY_POLICY)
    .type('html')
    .send(`<!doctype html>${renderToStaticMarkup(page)}`);
}

export function createShareRouter(
  db: Knex,
  {
    origin,
    limit,
    windowMs,
  }: { origin: string; limit: number; windowMs: number },
) {
  const router = Router();
  const movies = createMoviesRepository(db);
  router.use(
    rateLimit({
      windowMs,
      limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, res) =>
        sendPage(
          res,
          429,
          createElement(ShareErrorPage, {
            title: 'Bạn mở trang hơi nhanh',
            message: 'Bạn thử lại sau một phút nhé.',
          }),
        ),
    }),
  );

  router.get('/movies/:movieId', async (req, res) => {
    const params = movieParamsSchema.safeParse(req.params);
    if (!params.success) throw new MovieError(404, 'MOVIE_NOT_FOUND', '');
    const { movieId } = params.data;
    const [movie, schedule] = await Promise.all([
      movies.getPublic(movieId),
      listScreenings(
        db,
        { movieId, page: 1, pageSize: SHOWTIMES_MAX },
        'public',
      ),
    ]);
    if (!movie) throw new MovieError(404, 'MOVIE_NOT_FOUND', '');
    res.set('Cache-Control', PUBLIC_CACHE);
    sendPage(
      res,
      200,
      createElement(MovieSharePage, {
        movie,
        showtimes: schedule.data,
        total: schedule.pagination.total,
        origin,
      }),
    );
  });

  router.use(() => {
    throw new MovieError(404, 'PAGE_NOT_FOUND', '');
  });

  const handleError: ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const missing =
      error instanceof URIError ||
      (error instanceof MovieError && error.status === 404);
    if (!missing) req.log.error({ err: error }, 'Share page failed');
    sendPage(
      res,
      missing ? 404 : 503,
      createElement(
        ShareErrorPage,
        missing
          ? {
              title: 'Không tìm thấy phim',
              message: 'Phim có thể đã ngừng chiếu hoặc đường dẫn chưa đúng.',
            }
          : {
              title: 'Chưa tải được trang phim',
              message: 'Bạn thử lại sau ít phút nhé.',
            },
      ),
    );
  };
  router.use(handleError);
  return router;
}
