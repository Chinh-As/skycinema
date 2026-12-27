import { Router, type Request, type RequestHandler } from 'express';
import { rateLimit, type Store } from 'express-rate-limit';
import { z } from 'zod';
import {
  adminBookingRefundRequestSchema,
  bookingCombosQuerySchema,
  createBookingRequestSchema,
  paymentSimulationRequestSchema,
  createSeatHoldRequestSchema,
  lookupBookingRequestSchema,
  confirmCheckInRequestSchema,
  staffBookingListQuerySchema,
  userBookingListQuerySchema,
} from '@skycinema/contracts';
import { optionalAuth, requireAuth, requireRole } from '../auth/middleware';
import { BookingsError } from './bookings.errors';
import type { BookingsService } from './bookings.service';
import {
  grantBookingLookupAccess,
  resolveBookingActor,
  resolveBookingRequestContext,
} from './guest-session';

const showtimeIdParamsSchema = z.object({
  showtimeId: z.string().trim().min(1, 'Mã suất chiếu không hợp lệ.'),
});

const holdIdParamsSchema = z.object({
  holdId: z.string().uuid('Mã phiên giữ ghế phải là UUID hợp lệ.'),
});

const bookingIdParamsSchema = z.object({
  bookingId: z.string().trim().min(1, 'Mã đặt chỗ không hợp lệ.'),
});

const paymentTxParamsSchema = z.object({
  bookingId: z.string().trim().min(1, 'Mã đặt chỗ không hợp lệ.'),
  paymentTransactionId: z.string().trim().min(1, 'Mã giao dịch không hợp lệ.'),
});

export interface BookingsRouterOptions {
  lookupRateLimitMax?: number;
  lookupRateLimitStore?: Store;
  requireLiveStaffAccess?: RequestHandler;
  optionalLiveAccess?: RequestHandler;
}

export function createBookingsRouter(
  service: BookingsService,
  options?: BookingsRouterOptions,
): Router {
  const router = Router();
  const requireLiveAccess: RequestHandler =
    options?.requireLiveStaffAccess ?? ((_req, _res, next) => next());
  const optionalLiveAccess: RequestHandler =
    options?.optionalLiveAccess ?? ((_req, _res, next) => next());
  const lookupLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options?.lookupRateLimitMax ?? 15,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    passOnStoreError: true,
    ...(options?.lookupRateLimitStore
      ? { store: options.lookupRateLimitStore }
      : {}),
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message:
            'Bạn đã tra cứu quá nhiều lần. Vui lòng thử lại sau ít phút.',
        },
        requestId: String(req.id),
      });
    },
  });

  router.get(
    '/showtimes/:showtimeId/seats',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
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
    },
  );

  router.post(
    '/showtimes/:showtimeId/holds',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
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
          body.data.expectedTicketCount,
          body.data.studentSeatIds,
        );
        res.status(201).json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/holds/:holdId',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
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

        const context = resolveBookingRequestContext(req, res, {
          issueIfMissing: false,
        });
        const data = await service.getSeatHoldDetail(
          params.data.holdId,
          context,
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/holds/:holdId',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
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
    },
  );

  router.get('/bookings/combos', async (req, res, next) => {
    try {
      const query = bookingCombosQuerySchema.safeParse(req.query);
      if (!query.success) {
        throw new BookingsError(
          400,
          'VALIDATION_ERROR',
          query.error.issues[0]?.message ?? 'Mã rạp (cinemaId) không hợp lệ.',
          query.error.flatten(),
        );
      }
      const data = await service.listBookingCombos(query.data.cinemaId);
      res.json({ data });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/bookings',
    requireAuth,
    requireLiveAccess,
    async (req, res, next) => {
      try {
        const query = userBookingListQuerySchema.safeParse(req.query);
        if (!query.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            'Tham số phân trang hoặc phân loại danh sách vé không hợp lệ.',
            query.error.flatten(),
          );
        }

        const data = await service.listUserBookings(
          req.auth!.userId,
          query.data,
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/bookings',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
      try {
        const body = createBookingRequestSchema.safeParse(req.body);
        if (!body.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            body.error.issues[0]?.message ?? 'Dữ liệu đặt chỗ không hợp lệ.',
            body.error.flatten(),
          );
        }

        const context = resolveBookingRequestContext(req, res, {
          issueIfMissing: false,
        });
        const data = await service.createBooking(body.data, context);
        res.status(201).json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/bookings/lookup', lookupLimiter, async (req, res, next) => {
    try {
      const body = lookupBookingRequestSchema.safeParse(req.body);
      if (!body.success) {
        throw new BookingsError(
          400,
          'VALIDATION_ERROR',
          body.error.issues[0]?.message ?? 'Thông tin tra cứu không hợp lệ.',
          body.error.flatten(),
        );
      }

      const result = await service.lookupGuestBooking(
        body.data.bookingCode,
        body.data.email,
      );
      grantBookingLookupAccess(req, res, result.bookingId);
      res.json({ data: result.summary });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/bookings/:bookingId',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
      try {
        const params = bookingIdParamsSchema.safeParse(req.params);
        if (!params.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            params.error.issues[0]?.message ?? 'Mã đặt chỗ không hợp lệ.',
            params.error.flatten(),
          );
        }

        const context = resolveBookingRequestContext(req, res, {
          issueIfMissing: false,
        });
        const data = await service.getBookingDetail(
          params.data.bookingId,
          context,
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/bookings/:bookingId/payments',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
      try {
        const params = bookingIdParamsSchema.safeParse(req.params);
        if (!params.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            params.error.issues[0]?.message ?? 'Mã đặt chỗ không hợp lệ.',
            params.error.flatten(),
          );
        }

        const context = resolveBookingRequestContext(req, res, {
          issueIfMissing: false,
        });
        const result = await service.createPaymentTransaction(
          params.data.bookingId,
          context,
        );
        res.status(result.fresh ? 201 : 200).json(result.response);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/bookings/:bookingId/payments/:paymentTransactionId',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
      try {
        const params = paymentTxParamsSchema.safeParse(req.params);
        if (!params.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            params.error.issues[0]?.message ?? 'Tham số không hợp lệ.',
            params.error.flatten(),
          );
        }

        const context = resolveBookingRequestContext(req, res, {
          issueIfMissing: false,
        });
        const response = await service.getPaymentTransaction(
          params.data.bookingId,
          params.data.paymentTransactionId,
          context,
        );
        res.json(response);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/bookings/:bookingId/payments/:paymentTransactionId/simulate',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
      try {
        const params = paymentTxParamsSchema.safeParse(req.params);
        const body = paymentSimulationRequestSchema.safeParse(req.body);
        if (!params.success || !body.success || !req.is('application/json'))
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            'Kết quả mô phỏng không hợp lệ.',
          );
        await service.simulatePayment(
          params.data.bookingId,
          params.data.paymentTransactionId,
          body.data.status,
          resolveBookingRequestContext(req, res, { issueIfMissing: false }),
        );
        res.status(202).end();
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/bookings/:bookingId/cancel',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
      try {
        const params = bookingIdParamsSchema.safeParse(req.params);
        if (!params.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            'Mã đặt chỗ không hợp lệ.',
            params.error.flatten(),
          );
        }
        const data = await service.cancelBooking(
          params.data.bookingId,
          resolveBookingRequestContext(req, res, { issueIfMissing: false }),
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/admin/bookings/:bookingId/cancel',
    requireAuth,
    requireLiveAccess,
    async (req, res, next) => {
      try {
        if (!req.auth || !['admin', 'manager'].includes(req.auth.role)) {
          throw new BookingsError(
            403,
            'FORBIDDEN',
            'Bạn không có quyền hủy đơn với vai trò nhân viên.',
          );
        }
        const params = bookingIdParamsSchema.safeParse(req.params);
        if (!params.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            'Mã đặt chỗ không hợp lệ.',
            params.error.flatten(),
          );
        }
        const data = await service.cancelBookingAsStaff(
          params.data.bookingId,
          resolveBookingRequestContext(req, res, { issueIfMissing: false }),
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/bookings/:bookingId/refund-retry',
    optionalAuth,
    optionalLiveAccess,
    async (req, res, next) => {
      try {
        const params = bookingIdParamsSchema.safeParse(req.params);
        if (!params.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            'Mã đặt chỗ không hợp lệ.',
            params.error.flatten(),
          );
        }
        const data = await service.retryBookingRefund(
          params.data.bookingId,
          resolveBookingRequestContext(req, res, { issueIfMissing: false }),
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/admin/bookings/:bookingId/refund-retry',
    requireAuth,
    requireLiveAccess,
    async (req, res, next) => {
      try {
        if (!req.auth || !['admin', 'manager'].includes(req.auth.role)) {
          throw new BookingsError(
            403,
            'FORBIDDEN',
            'Bạn không có quyền thử lại hoàn tiền với vai trò nhân viên.',
          );
        }
        const params = bookingIdParamsSchema.safeParse(req.params);
        if (!params.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            'Mã đặt chỗ không hợp lệ.',
            params.error.flatten(),
          );
        }
        const data = await service.retryBookingRefundAsStaff(
          params.data.bookingId,
          resolveBookingRequestContext(req, res, { issueIfMissing: false }),
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post('/internal/bookings/payment-callback', async (req, res, next) => {
    try {
      const reqWithRaw = req as Request & { rawBody?: string };
      const rawBody = reqWithRaw.rawBody ?? JSON.stringify(req.body ?? {});
      const ack = await service.processPaymentCallback({
        rawBody,
        timestampHeader: req.get('X-Payment-Timestamp'),
        signatureHeader: req.get('X-Payment-Signature'),
        body: req.body,
      });
      res.json({ data: ack });
    } catch (err) {
      next(err);
    }
  });

  router.post('/internal/bookings/refund-callback', async (req, res, next) => {
    try {
      const reqWithRaw = req as Request & { rawBody?: string };
      const ack = await service.processRefundCallback({
        rawBody: reqWithRaw.rawBody ?? JSON.stringify(req.body ?? {}),
        timestampHeader: req.get('X-Payment-Timestamp'),
        signatureHeader: req.get('X-Payment-Signature'),
        body: req.body,
      });
      res.json({ data: ack });
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/staff/bookings',
    requireAuth,
    requireLiveAccess,
    async (req, res, next) => {
      try {
        const query = staffBookingListQuerySchema.safeParse(req.query);
        if (!query.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            'Bộ lọc danh sách đặt chỗ không hợp lệ.',
            query.error.flatten(),
          );
        }
        const data = await service.getStaffBookings(
          query.data,
          req.auth ?? null,
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/staff/showtimes',
    requireAuth,
    requireLiveAccess,
    async (req, res, next) => {
      try {
        const data = await service.getStaffShowtimes(req.auth ?? null);
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/staff/showtimes/:showtimeId/audience',
    requireAuth,
    requireLiveAccess,
    async (req, res, next) => {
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
        const data = await service.getShowtimeAudience(
          params.data.showtimeId,
          req.auth ?? null,
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/staff/showtimes/:showtimeId/tickets/validate',
    requireAuth,
    requireLiveAccess,
    async (req, res, next) => {
      try {
        const params = showtimeIdParamsSchema.safeParse(req.params);
        const body = confirmCheckInRequestSchema.safeParse(req.body);
        if (!params.success || !body.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            'Thông tin vé cần kiểm tra không hợp lệ.',
          );
        }
        const data = await service.validateStaffTicket(
          params.data.showtimeId,
          body.data.ticketCode,
          req.auth ?? null,
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/staff/showtimes/:showtimeId/check-ins',
    requireAuth,
    requireLiveAccess,
    async (req, res, next) => {
      try {
        const params = showtimeIdParamsSchema.safeParse(req.params);
        const body = confirmCheckInRequestSchema.safeParse(req.body);
        if (!params.success || !body.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            'Thông tin xác nhận check-in không hợp lệ.',
          );
        }
        const data = await service.confirmStaffCheckIn(
          params.data.showtimeId,
          body.data.ticketCode,
          req.auth ?? null,
        );
        res.json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/admin/bookings/:bookingId/refund',
    requireAuth,
    requireRole('admin', 'manager'),
    requireLiveAccess,
    async (req, res, next) => {
      try {
        const params = bookingIdParamsSchema.safeParse(req.params);
        if (!params.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            params.error.issues[0]?.message ?? 'Mã đặt chỗ không hợp lệ.',
            params.error.flatten(),
          );
        }
        const body = adminBookingRefundRequestSchema.safeParse(req.body);
        if (!body.success) {
          throw new BookingsError(
            400,
            'VALIDATION_ERROR',
            body.error.issues[0]?.message ?? 'Yêu cầu hoàn tiền không hợp lệ.',
            body.error.flatten(),
          );
        }
        const data = await service.refundBooking(
          params.data.bookingId,
          body.data,
          req.auth!,
        );
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
