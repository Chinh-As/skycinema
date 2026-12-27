import { readDefaultPrices, physicalRates } from './default-prices';
import { requireCurrentCinemaAccess } from './cinema-permissions';
import { CinemaInUse, LayoutConflict } from './cinemas.repository';
import { Router, type ErrorRequestHandler } from 'express';
import { requireAuth, requireRole } from '../auth';
import type { Knex } from 'knex';
import { ZodError } from 'zod';
import {
  cinemaParamsSchema,
  priceSheetSchema,
  saveRoomSeatsSchema,
  cinemaRoomParamsSchema,
  cinemaShowtimeLayoutParamsSchema,
  cinemasListQuerySchema,
  createCinemaRoomSchema,
  createCinemaSchema,
  updateCinemaRoomSchema,
  updateCinemaSchema,
} from '@skycinema/contracts';
import { createCinemasRepository } from './cinemas.repository';

class CinemaResourceNotFound extends Error {
  constructor(readonly resource: 'CINEMA' | 'ROOM') {
    super(
      resource === 'CINEMA'
        ? 'Không tìm thấy cụm rạp'
        : 'Không tìm thấy phòng chiếu',
    );
  }
}

function requireFound<T>(value: T | undefined, resource: 'CINEMA' | 'ROOM'): T {
  if (value === undefined) throw new CinemaResourceNotFound(resource);
  return value;
}

const handleCinemaError: ErrorRequestHandler = (
  error: unknown,
  req,
  res,
  next,
) => {
  const requestId = String(req.id);

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu rạp hoặc phòng không hợp lệ',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          code: issue.code,
        })),
      },
      requestId,
    });
    return;
  }

  if (error instanceof LayoutConflict) {
    res
      .status(409)
      .json({ error: { code: error.code, message: error.message }, requestId });
    return;
  }

  if (error instanceof CinemaInUse) {
    res.status(409).json({
      error: {
        code: 'CINEMA_IN_USE',
        message:
          'Không thể ngừng hoạt động khi còn suất đang mở bán hoặc đang chiếu.',
      },
      requestId,
    });
    return;
  }

  if (error instanceof CinemaResourceNotFound) {
    res.status(404).json({
      error: { code: `${error.resource}_NOT_FOUND`, message: error.message },
      requestId,
    });
    return;
  }

  if (
    error instanceof Error &&
    'code' in error &&
    error.code === '23505' &&
    'constraint' in error
  ) {
    if (
      error.constraint === 'cinemas_code_unique' ||
      error.constraint === 'rooms_cinema_code_unique'
    ) {
      res.status(409).json({
        error: {
          code: 'DUPLICATE_CODE',
          message:
            error.constraint === 'cinemas_code_unique'
              ? 'Mã cụm rạp đã được sử dụng'
              : 'Mã phòng đã được sử dụng trong cụm rạp',
        },
        requestId,
      });
      return;
    }
  }

  next(error);
};

export function createCinemasRouter(
  db: Knex,
  seatEventBus?: import('../bookings/seat-stream').SeatEventBus,
) {
  const router = Router();
  const cinemas = createCinemasRepository(db, seatEventBus);
  router.use(
    requireAuth,
    requireRole('admin', 'manager'),
    requireCurrentCinemaAccess(db),
  );
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.auth?.role === 'manager' && !['GET', 'HEAD'].includes(req.method)) {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Chỉ quản trị viên được sửa rạp và phòng',
        },
        requestId: String(req.id),
      });
      return;
    }
    next();
  });
  router.param('cinemaId', (req, _res, next, id: string) => {
    if (
      req.auth?.role === 'manager' &&
      !req.auth.cinemaIds.includes(id.toLowerCase())
    )
      return next(new CinemaResourceNotFound('CINEMA'));
    next();
  });

  router.get('/', async (req, res) => {
    res.json(
      await cinemas.listCinemas(
        cinemasListQuerySchema.parse(req.query),
        req.auth?.role === 'manager' ? req.auth.cinemaIds : undefined,
      ),
    );
  });
  router.post('/', async (req, res) => {
    const cinema = await cinemas.createCinema(
      createCinemaSchema.parse(req.body),
    );
    res
      .location(`${req.baseUrl}/${cinema.id}`)
      .status(201)
      .json({ data: cinema });
  });
  router.get('/:cinemaId', async (req, res) => {
    const { cinemaId } = cinemaParamsSchema.parse(req.params);
    res.json({
      data: requireFound(await cinemas.getCinema(cinemaId), 'CINEMA'),
    });
  });
  router.patch('/:cinemaId', async (req, res) => {
    const { cinemaId } = cinemaParamsSchema.parse(req.params);
    const input = updateCinemaSchema.parse(req.body);
    res.json({
      data: requireFound(await cinemas.updateCinema(cinemaId, input), 'CINEMA'),
    });
  });
  router.get('/:cinemaId/default-prices', async (req, res) => {
    const { cinemaId } = cinemaParamsSchema.parse(req.params);
    requireFound(await cinemas.getCinema(cinemaId), 'CINEMA');
    const prices = await readDefaultPrices(db, cinemaId);
    res.json({ data: prices ?? null });
  });
  router.put('/:cinemaId/default-prices', async (req, res) => {
    const { cinemaId } = cinemaParamsSchema.parse(req.params);
    const prices = priceSheetSchema.parse(req.body);
    requireFound(await cinemas.getCinema(cinemaId), 'CINEMA');
    await db('cinema_default_prices')
      .insert({ cinema_id: cinemaId, ...physicalRates(prices) })
      .onConflict('cinema_id')
      .merge(physicalRates(prices));
    res.json({ data: prices });
  });
  router.get('/:cinemaId/rooms', async (req, res) => {
    const { cinemaId } = cinemaParamsSchema.parse(req.params);
    const query = cinemasListQuerySchema.parse(req.query);
    res.json(requireFound(await cinemas.listRooms(cinemaId, query), 'CINEMA'));
  });
  router.post('/:cinemaId/rooms', async (req, res) => {
    const { cinemaId } = cinemaParamsSchema.parse(req.params);
    const input = createCinemaRoomSchema.parse(req.body);
    const room = requireFound(
      await cinemas.createRoom(cinemaId, input),
      'CINEMA',
    );
    res
      .location(`${req.baseUrl}/${cinemaId}/rooms/${room.id}`)
      .status(201)
      .json({ data: room });
  });
  router.get('/:cinemaId/rooms/:roomId', async (req, res) => {
    const { cinemaId, roomId } = cinemaRoomParamsSchema.parse(req.params);
    res.json({
      data: requireFound(await cinemas.getRoom(cinemaId, roomId), 'ROOM'),
    });
  });
  router.patch('/:cinemaId/rooms/:roomId', async (req, res) => {
    const { cinemaId, roomId } = cinemaRoomParamsSchema.parse(req.params);
    const input = updateCinemaRoomSchema.parse(req.body);
    res.json({
      data: requireFound(
        await cinemas.updateRoom(cinemaId, roomId, input),
        'ROOM',
      ),
    });
  });
  router.get('/:cinemaId/rooms/:roomId/seats', async (req, res) => {
    const { cinemaId, roomId } = cinemaRoomParamsSchema.parse(req.params);
    res.json({
      data: requireFound(await cinemas.getRoomSeats(cinemaId, roomId), 'ROOM'),
    });
  });

  router.put('/:cinemaId/rooms/:roomId/seats', async (req, res) => {
    const { cinemaId, roomId } = cinemaRoomParamsSchema.parse(req.params);
    const input = saveRoomSeatsSchema.parse(req.body);
    res.json({
      data: requireFound(
        await cinemas.saveRoomSeats(cinemaId, roomId, input),
        'ROOM',
      ),
    });
  });

  router.use(handleCinemaError);
  return router;
}

export function createShowtimeLayoutRouter(db: Knex) {
  const router = Router();
  const cinemas = createCinemasRepository(db);

  router.get('/:showtimeId/seat-layout', async (req, res) => {
    const params = cinemaShowtimeLayoutParamsSchema.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Mã suất chiếu phải là UUID viết thường',
        },
        requestId: String(req.id),
      });
      return;
    }

    const layout = await cinemas.getShowtimeSeatLayout(params.data.showtimeId);
    if (!layout) {
      res.status(404).json({
        error: {
          code: 'SHOWTIME_NOT_FOUND',
          message: 'Không tìm thấy sơ đồ cho suất đang mở bán',
        },
        requestId: String(req.id),
      });
      return;
    }
    res.json({ data: layout });
  });

  return router;
}
