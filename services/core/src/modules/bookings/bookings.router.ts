import { Router } from 'express';
import { z } from 'zod';
import { createSeatHoldRequestSchema } from '@skycinema/contracts';
import { BookingsError } from './bookings.errors';
import type { BookingsService } from './bookings.service';
import { resolveBookingActor } from './guest-session';

const showtimeIdParamsSchema = z.object({
  showtimeId: z.string().trim().min(1, 'Mã suất chiếu không hợp lệ.'),
});

const holdIdParamsSchema = z.object({
  holdId: z.string().uuid('Mã phiên giữ ghế phải là UUID hợp lệ.'),
});

export function createBookingsRouter(service: BookingsService): Router {
  const router = Router();

  router.get('/showtimes/:showtimeId/seats', async (req, res, next) => {
    try {
      const params = showtimeIdParamsSchema.safeParse(req.params);
      if (!params.success) {
        throw new BookingsError(
          400,
          'VALIDATION_ERROR',
          'Mã suất chiếu không hợp lệ.',
          params.error.flatten(),
        );
      }

      const actor = resolveBookingActor(req, res, { issueIfMissing: true });
      const data = await service.getShowtimeSeatMap(
        params.data.showtimeId,
        actor,
      );
      res.json({ data });
    } catch (err) {
      next(err);
    }
  });

  router.post('/showtimes/:showtimeId/holds', async (req, res, next) => {
    try {
      const params = showtimeIdParamsSchema.safeParse(req.params);
      if (!params.success) {
        throw new BookingsError(
          400,
          'VALIDATION_ERROR',
          'Mã suất chiếu không hợp lệ.',
          params.error.flatten(),
        );
      }

      const body = createSeatHoldRequestSchema.safeParse(req.body);
      if (!body.success) {
        throw new BookingsError(
          400,
          'VALIDATION_ERROR',
          body.error.issues[0]?.message ?? 'Danh sách ghế không hợp lệ.',
          body.error.flatten(),
        );
      }

      const actor = resolveBookingActor(req, res, { issueIfMissing: true });
      if (!actor) {
        throw new BookingsError(
          400,
          'VALIDATION_ERROR',
          'Không xác định được phiên khách hàng.',
        );
      }

      const data = await service.holdSeats(
        params.data.showtimeId,
        body.data.seatIds,
        actor,
      );
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/holds/:holdId', async (req, res, next) => {
    try {
      const params = holdIdParamsSchema.safeParse(req.params);
      if (!params.success) {
        throw new BookingsError(
          400,
          'VALIDATION_ERROR',
          params.error.issues[0]?.message ?? 'Mã phiên giữ ghế không hợp lệ.',
          params.error.flatten(),
        );
      }

      const actor = resolveBookingActor(req, res, { issueIfMissing: false });
      const data = await service.releaseHold(params.data.holdId, actor);
      res.json({ data });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
