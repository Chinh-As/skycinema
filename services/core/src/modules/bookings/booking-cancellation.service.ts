import {
  buildRefundIdempotencyKey,
  refundCallbackPayloadSchema,
  type RefundCallbackAck,
  type RefundReason,
  type BookingCancellationResult,
} from '@skycinema/contracts';
import type { Knex } from 'knex';
import { verifyPaymentCallbackSignature } from '@skycinema/contracts/payment-signature';
import { hasStaffCinemaScope } from '../auth/middleware';
import type { BookingsRepository } from './bookings.repository';
import { BookingsError } from './bookings.errors';
import {
  isDirectBookingOwner,
  resolveBookingShowtime,
} from './booking-helpers';
import {
  cancelBookingAtomic,
  handleRefundCallbackAtomic,
  updateBookingRefundProjection,
  type BookingCancellationRecord,
} from './booking-cancellation.repository';
import type { BookingRequestContext } from './guest-session';
import type { PaymentServiceClient } from './payment-client';
import type { SeatLayoutProvider } from './seat-layout-provider';
import type { SeatEventBus } from './seat-stream';

export class BookingCancellationService {
  constructor(
    private readonly database: Knex,
    private readonly repository: BookingsRepository,
    private readonly layoutProvider: SeatLayoutProvider,
    private readonly paymentServiceClient: PaymentServiceClient,
    private readonly paymentCallbackSecret: string,
    private readonly seatEventBus?: SeatEventBus,
  ) {}

  async cancelBooking(
    idOrCode: string,
    context: BookingRequestContext,
    options: { allowStaff?: boolean } = {},
  ): Promise<BookingCancellationResult> {
    const booking = await this.repository.findBookingByIdOrCode(idOrCode);
    if (!booking)
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt chỗ.',
      );
    const isStaffOverride =
      options.allowStaff &&
      (context.auth?.role === 'admin' || context.auth?.role === 'manager');
    if (!isStaffOverride && !isDirectBookingOwner(booking, context)) {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền hủy đơn đặt chỗ này.',
      );
    }
    const showtime = await resolveBookingShowtime(
      booking,
      this.repository,
      this.layoutProvider,
    );
    if (
      isStaffOverride &&
      !hasStaffCinemaScope(context.auth!, showtime.cinemaId)
    ) {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không được phân công tại rạp của đơn đặt chỗ này.',
      );
    }
    const actor = isStaffOverride
      ? {
          type:
            context.auth!.role === 'admin'
              ? ('admin' as const)
              : ('staff' as const),
          id: context.auth!.userId,
        }
      : context.auth
        ? { type: 'user' as const, id: context.auth.userId }
        : context.guestSessionHash
          ? { type: 'guest' as const, id: context.guestSessionHash }
          : null;
    if (!actor)
      throw new BookingsError(
        401,
        'UNAUTHORIZED',
        'Vui lòng đăng nhập hoặc xác minh phiên khách.',
      );

    const cancelled = await cancelBookingAtomic(this.database, {
      bookingId: booking.id,
      showtimeStartsAt: new Date(showtime.startsAtIso),
      actor,
      reason: isStaffOverride
        ? context.auth!.role === 'admin'
          ? 'Quản trị viên hủy đơn đã thanh toán'
          : 'Nhân viên quản lý hủy đơn đã thanh toán'
        : undefined,
    });
    if (cancelled.releasedSeats) {
      await this.seatEventBus?.publish({
        showtimeId: cancelled.releasedSeats.showtimeId,
        changedSeats: cancelled.releasedSeats.seatIds.map((seatId) => ({
          seatId,
          status: 'available' as const,
        })),
        serverNowIso: new Date().toISOString(),
      });
    }
    return this.tryRefund(cancelled);
  }

  async retryRefund(
    idOrCode: string,
    context: BookingRequestContext,
    options: { allowStaff?: boolean } = {},
  ): Promise<BookingCancellationResult> {
    const booking = await this.repository.findBookingByIdOrCode(idOrCode);
    if (!booking)
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        'Không tìm thấy đơn đặt chỗ.',
      );
    const isStaffOverride =
      options.allowStaff &&
      (context.auth?.role === 'admin' || context.auth?.role === 'manager');
    if (!isStaffOverride && !isDirectBookingOwner(booking, context)) {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền thử lại hoàn tiền cho đơn này.',
      );
    }
    if (isStaffOverride) {
      const showtime = await resolveBookingShowtime(
        booking,
        this.repository,
        this.layoutProvider,
      );
      if (!hasStaffCinemaScope(context.auth!, showtime.cinemaId)) {
        throw new BookingsError(
          403,
          'FORBIDDEN',
          'Bạn không được phân công tại rạp của đơn đặt chỗ này.',
        );
      }
    }
    if (booking.status !== 'cancelled') {
      throw new BookingsError(
        409,
        'CANCELLATION_NOT_ALLOWED',
        'Chỉ đơn đã hủy mới được thử lại hoàn tiền.',
      );
    }
    if (booking.refundStatus === 'none') {
      throw new BookingsError(
        409,
        'CANCELLATION_NOT_ALLOWED',
        'Đơn hủy chưa thanh toán không có yêu cầu hoàn tiền.',
      );
    }
    await this.database('core_refund_jobs')
      .where({ booking_id: booking.id, status: 'failed' })
      .update({
        status: 'pending',
        attempt_count: 0,
        next_attempt_at: new Date(),
        last_error_code: null,
        updated_at: new Date(),
      });
    return this.tryRefund({
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      bookingStatus: 'cancelled',
      refundStatus:
        booking.refundStatus === 'refunded' || booking.refundStatus === 'failed'
          ? booking.refundStatus
          : 'pending',
      refundAmountVnd:
        booking.refundAmountVnd && booking.refundAmountVnd > 0
          ? booking.refundAmountVnd
          : booking.totalVnd,
      refundId: null,
      paymentTransactionRef: booking.paymentTransactionRef,
    });
  }

  async processRefundCallback(options: {
    rawBody: string;
    timestampHeader: string | undefined;
    signatureHeader: string | undefined;
    body: unknown;
  }): Promise<RefundCallbackAck['data']> {
    const signature = verifyPaymentCallbackSignature({
      rawBody: options.rawBody,
      timestampHeader: options.timestampHeader,
      signatureHeader: options.signatureHeader,
      secret: this.paymentCallbackSecret,
    });
    if (!signature.ok) {
      throw new BookingsError(
        401,
        'PAYMENT_SIGNATURE_INVALID',
        'Chữ ký hoặc dấu thời gian callback hoàn tiền không hợp lệ.',
        { reason: signature.reason },
      );
    }
    const parsed = refundCallbackPayloadSchema.safeParse(options.body);
    if (!parsed.success) {
      throw new BookingsError(
        400,
        'VALIDATION_ERROR',
        'Dữ liệu callback hoàn tiền không hợp lệ.',
        parsed.error.flatten(),
      );
    }
    return handleRefundCallbackAtomic(this.database, parsed.data);
  }

  private async tryRefund(
    cancellation: BookingCancellationRecord,
  ): Promise<BookingCancellationResult> {
    if (
      cancellation.refundStatus === 'none' ||
      cancellation.refundStatus === 'refunded'
    )
      return this.toResult(cancellation);
    if (!cancellation.paymentTransactionRef) return this.toResult(cancellation);

    try {
      const job = await this.database('core_refund_jobs')
        .where({ booking_id: cancellation.bookingId })
        .first<{ reason: RefundReason; amount_vnd: number }>(
          'reason',
          'amount_vnd',
        );
      const response = await this.paymentServiceClient.refundTransaction(
        cancellation.paymentTransactionRef,
        {
          reason: job?.reason ?? 'booking_cancelled',
          amountVnd: job
            ? Number(job.amount_vnd)
            : cancellation.refundAmountVnd,
        },
        buildRefundIdempotencyKey(
          cancellation.bookingId,
          cancellation.paymentTransactionRef,
        ),
      );
      const refundStatus =
        response.data.status === 'succeeded'
          ? 'refunded'
          : response.data.status;
      await updateBookingRefundProjection(this.database, {
        bookingId: cancellation.bookingId,
        refundId: response.data.refundId,
        refundStatus,
      });
      return {
        ...this.toResult(cancellation),
        refundStatus,
        refundId: response.data.refundId,
      };
    } catch {
      // Cancellation has already committed. An unknown Payment outcome stays pending for retry/callback.
      return this.toResult(cancellation);
    }
  }

  private toResult(
    cancellation: BookingCancellationRecord,
  ): BookingCancellationResult {
    return {
      bookingId: cancellation.bookingId,
      bookingStatus: 'cancelled',
      refundStatus: cancellation.refundStatus,
      refundAmountVnd: cancellation.refundAmountVnd,
      refundId: cancellation.refundId ?? undefined,
    };
  }
}
