import { requireCurrentCinemaAccess } from './cinema-permissions';
import { Router, type ErrorRequestHandler, type Request } from 'express';
import type { Knex } from 'knex';
import { ZodError } from 'zod';
import {
  adminScheduleQuerySchema,
  cancellationPreviewSchema,
  cancelShowtimeRequestSchema,
  cancelShowtimeResponseSchema,
  MAX_CINEMA_UNIT_PRICE,
  scheduleQuerySchema,
  cinemasListQuerySchema,
  priceSheetSchema,
  scheduleIdSchema,
  showtimeInputSchema,
  showtimePatchSchema,
  comboInputSchema,
  comboPatchSchema,
  cinemaFilterSchema,
} from '@skycinema/contracts';
import { requireAuth, requireRole } from '../auth';
import { cancelShowtimeForIncident } from '../bookings/showtime-cancellation.service';
import type { SeatEventBus } from '../bookings/seat-stream';
import { ONLINE_SALES_CUTOFF_MS } from '../bookings/bookings.repository';
import {
  paginate,
  listScreenings,
  previewCancellation,
  createScreening,
  editScreening,
  savePrices,
  ScheduleError,
  found,
  comboColumns,
} from './scheduling.repository';

const comboFields = Object.entries(comboColumns).map(
  ([key, column]) => column + ' as ' + key,
);
const handleError: ErrorRequestHandler = (err, req, res, next) => {
  let failure: ScheduleError;
  if (err instanceof ScheduleError) failure = err;
  else if (err instanceof ZodError)
    failure = new ScheduleError(
      'VALIDATION_ERROR',
      'Dữ liệu không hợp lệ. Hãy kiểm tra các trường đã nhập.',
      400,
    );
  else if (err.code === '23P01')
    failure = new ScheduleError(
      'SCHEDULE_CONFLICT',
      'Phòng đã có suất chiếu trong khoảng thời gian này',
    );
  else if (err.code === '23505')
    failure = new ScheduleError(
      'DUPLICATE_CODE',
      'Mã combo đã tồn tại trong rạp',
    );
  else if (err.code === '23514')
    failure = new ScheduleError(
      'INVALID_SHOWTIME',
      'Kiểm tra lại phòng, sơ đồ ghế và trạng thái suất chiếu',
    );
  else return next(err);
  res.status(failure.status).json({
    error: { code: failure.code, message: failure.message },
    requestId: String(req.id),
  });
};
function scope(req: Request) {
  return req.auth?.role === 'manager' ? req.auth.cinemaIds : undefined;
}
export function createSchedulingRouter(db: Knex, seatEventBus?: SeatEventBus) {
  const router = Router();
  router.use(['/admin/showtimes', '/admin/combos'], (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  const current = requireCurrentCinemaAccess(db);
  const admin = [requireAuth, requireRole('admin'), current];
  const operator = [requireAuth, requireRole('admin', 'manager'), current];
  router.get('/showtimes', async (req, res) => {
    res.json(
      await listScreenings(db, scheduleQuerySchema.parse(req.query), 'public'),
    );
  });
  router.get('/admin/showtimes', ...operator, async (req, res) => {
    const result = await listScreenings(
      db,
      adminScheduleQuerySchema.parse(req.query),
      scope(req),
    );
    res.json({
      ...result,
      serverNowIso: new Date().toISOString(),
      salesCutoffMs: ONLINE_SALES_CUTOFF_MS,
    });
  });
  router.get('/admin/showtimes/films', ...operator, async (req, res) => {
    const q = db('movies')
      .select(
        'tmdb_id as tmdbId',
        'status',
        'id',
        'title',
        'duration_minutes as durationMinutes',
        db.raw(`to_char(release_date, 'YYYY-MM-DD') as "releaseDate"`),
      )
      .where(function () {
        this.where({ status: 'active' }).orWhere(function () {
          this.where({ status: 'draft' }).whereNotNull('tmdb_id');
        });
      })
      .orderBy(['title', 'id']);
    res.json(await paginate(q, cinemasListQuerySchema.parse(req.query)));
  });
  router.post('/admin/showtimes', ...operator, async (req, res) => {
    const data = await createScreening(
      db,
      showtimeInputSchema.parse(req.body),
      scope(req),
    );
    res.status(201).json({ data });
  });
  router.patch('/admin/showtimes/:id', ...operator, async (req, res) => {
    const { id } = scheduleIdSchema.parse(req.params);
    res.json({
      data: await editScreening(
        db,
        id,
        showtimePatchSchema.parse(req.body),
        scope(req),
      ),
    });
  });
  router.get(
    '/admin/showtimes/:id/cancel-preview',
    ...operator,
    async (req, res) => {
      const { id } = scheduleIdSchema.parse(req.params);
      res.json(
        cancellationPreviewSchema.parse({
          data: await previewCancellation(db, id, scope(req)),
        }),
      );
    },
  );
  router.post('/admin/showtimes/:id/cancel', ...operator, async (req, res) => {
    const { id } = scheduleIdSchema.parse(req.params);
    const { reason } = cancelShowtimeRequestSchema.parse(req.body);
    const data = await cancelShowtimeForIncident(
      db,
      { showtimeId: id, reason, auth: req.auth! },
      seatEventBus,
    );
    res.json(cancelShowtimeResponseSchema.parse({ data }));
  });
  router.put('/admin/showtimes/:id/prices', ...admin, async (req, res) => {
    const { id } = scheduleIdSchema.parse(req.params);
    res.json({
      data: await savePrices(db, id, priceSheetSchema.parse(req.body)),
    });
  });
  for (const publicFeed of [true, false]) {
    router.get(
      publicFeed ? '/combos' : '/admin/combos',
      ...(publicFeed ? [] : admin),
      async (req, res) => {
        const filters = cinemaFilterSchema.parse(req.query);
        const q = db('combos')
          .select(comboColumns)
          .where({ cinema_id: filters.cinemaId })
          .orderBy('code');
        if (publicFeed)
          q.where({ is_active: true })
            .where('price_vnd', '<=', MAX_CINEMA_UNIT_PRICE)
            .whereIn(
              'cinema_id',
              db('cinemas').select('id').where({ is_active: true }),
            );
        res.json(await paginate(q, filters));
      },
    );
  }
  router.post('/admin/combos', ...admin, async (req, res) => {
    const { cinemaId, priceVnd, isActive, ...rest } = comboInputSchema.parse(
      req.body,
    );
    found(await db('cinemas').where({ id: cinemaId }).first('id'));
    const [row] = await db('combos')
      .insert({
        ...rest,
        cinema_id: cinemaId,
        price_vnd: priceVnd,
        is_active: isActive,
      })
      .returning(comboFields);
    res.status(201).json({ data: row });
  });
  router.patch('/admin/combos/:id', ...admin, async (req, res) => {
    const { id } = scheduleIdSchema.parse(req.params);
    const { priceVnd, isActive, ...rest } = comboPatchSchema.parse(req.body);
    const [row] = await db('combos')
      .where({ id })
      .update({
        ...rest,
        price_vnd: priceVnd,
        is_active: isActive,
        updated_at: db.fn.now(),
      })
      .returning(comboFields);
    res.json({ data: found(row) });
  });
  router.use(handleError);
  return router;
}
