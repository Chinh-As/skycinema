import {
  buildRefundIdempotencyKey,
  paymentCallbackPayloadSchema,
  type AdminBookingRefundRequest,
  type PaymentCallbackAck,
  type PaymentRefundResponse,
  type PaymentTransactionResponse,
} from '@skycinema/contracts';
import { env } from '../../config';
import { verifyPaymentCallbackSignature } from '@skycinema/contracts/payment-signature';
import {
  isDirectBookingOwner,
  resolveBookingShowtime,
  resolveBookingVisibility,
} from './booking-helpers';
import { BookingsError } from './bookings.errors';
import type { BookingsRepository } from './bookings.repository';
import type { BookingRequestContext } from './guest-session';
import type { PaymentServiceClient } from './payment-client';
import type { SeatLayoutProvider } from './seat-layout-provider';
import type { SeatEventBus } from './seat-stream';

export class BookingPaymentService {
  constructor(
    private readonly repository: BookingsRepository,
    private readonly layoutProvider: SeatLayoutProvider,
    private readonly paymentServiceClient: PaymentServiceClient,
    private readonly paymentCallbackSecret: string,
    private readonly seatEventBus?: SeatEventBus,
  ) {}

  async createPaymentTransaction(
    idOrCode: string,
    context: BookingRequestContext,
  ): Promise<{ fresh: boolean; response: PaymentTransactionResponse }> {
    if (!context.auth && !context.guestSessionHash) {
      throw new BookingsError(
        401,
        'UNAUTHORIZED',
        'Vui lòng đăng nhập hoặc dùng phiên đặt chỗ gốc để thanh toán.',
      );
    }

    const record = await this.repository.findBookingByIdOrCode(idOrCode);
    if (!record) {
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        `Không tìm thấy đơn đặt chỗ "${idOrCode}".`,
      );
    }

    if (!isDirectBookingOwner(record, context)) {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền khởi tạo giao dịch thanh toán cho đơn đặt chỗ này.',
      );
    }

    if (record.status === 'expired') {
      throw new BookingsError(
        409,
        'BOOKING_EXPIRED',
        'Đơn đặt chỗ đã hết hạn giữ ghế. Vui lòng chọn ghế lại.',
      );
    }

    if (record.status !== 'pending_payment') {
      throw new BookingsError(
        409,
        'BOOKING_NOT_PAYABLE',
        'Đơn đặt chỗ không ở trạng thái chờ thanh toán.',
      );
    }

    if (record.paymentTransactionRef) {
      const existingTx = await this.paymentServiceClient.getTransaction(
        record.paymentTransactionRef,
      );
      if (existingTx) {
        const existingStatus = existingTx.data.status;
        if (existingStatus === 'pending' || existingStatus === 'succeeded') {
          return { fresh: false, response: existingTx };
        }
      }
    }

    let idempotencyKey: string;
    if (record.paymentTransactionRef) {
      // Previous transaction is failed/expired (or missing upstream):
      // anchor the retry key on that unique transaction ID so repeated retries
      // never collide even before callbacks arrive, and never regress backwards.
      idempotencyKey =
        `tx-init:${record.bookingCode}:${record.paymentTransactionRef}`.slice(
          0,
          128,
        );
    } else {
      const failedEvents = await this.repository.countFailedPaymentEvents(
        record.id,
      );
      const attemptNo = failedEvents + 1;
      idempotencyKey =
        attemptNo === 1
          ? `tx-init:${record.bookingCode}`
          : `tx-init:${record.bookingCode}:${attemptNo}`;
    }

    const totalSeatCount = record.seats.reduce(
      (sum, s) => sum + s.seatCount,
      0,
    );
    const created = await this.paymentServiceClient.createTransaction({
      bookingRef: record.bookingCode,
      amountVnd: record.totalVnd,
      currency: 'VND',
      expiresAtIso: record.holdExpiresAt.toISOString(),
      description: `SkyCinema ${record.bookingCode} - ${totalSeatCount} ghe`,
      idempotencyKey,
    });

    await this.repository.setPaymentTransactionRef(
      record.id,
      created.response.data.paymentTransactionId,
    );
    return created;
  }

  private get simulator() {
    if (
      env.PAYMENT_SIMULATION_ENABLED !== 'true' ||
      env.PAYMENT_CALLBACK_ENABLED !== 'true'
    )
      return undefined;
    return this.paymentServiceClient.simulateTransaction?.bind(
      this.paymentServiceClient,
    );
  }

  get simulationEnabled(): boolean {
    return Boolean(this.simulator);
  }

  async simulatePayment(
    idOrCode: string,
    paymentTransactionId: string,
    status: 'succeeded' | 'failed',
    context: BookingRequestContext,
  ): Promise<void> {
    const simulate = this.simulator;
    if (!simulate) {
      throw new BookingsError(
        404,
        'PAYMENT_NOT_FOUND',
        'Chức năng mô phỏng đang tắt.',
      );
    }

    if (!context.auth && !context.guestSessionHash) {
      throw new BookingsError(
        401,
        'UNAUTHORIZED',
        'Vui lòng đăng nhập hoặc dùng phiên đặt chỗ gốc để thanh toán.',
      );
    }

    const record = await this.repository.findBookingByIdOrCode(idOrCode);
    if (!record) {
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        `Không tìm thấy đơn đặt chỗ "${idOrCode}".`,
      );
    }
    if (!isDirectBookingOwner(record, context)) {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền khởi tạo giao dịch thanh toán cho đơn đặt chỗ này.',
      );
    }
    if (
      record.status !== 'pending_payment' ||
      record.paymentTransactionRef !== paymentTransactionId
    ) {
      throw new BookingsError(
        404,
        'PAYMENT_NOT_FOUND',
        'Không tìm thấy giao dịch hiện tại.',
      );
    }

    await simulate(paymentTransactionId, status);
  }

  async getPaymentTransaction(
    idOrCode: string,
    paymentTransactionId: string,
    context: BookingRequestContext,
  ): Promise<PaymentTransactionResponse> {
    const record = await this.repository.findBookingByIdOrCode(idOrCode);
    if (!record) {
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        `Không tìm thấy đơn đặt chỗ "${idOrCode}".`,
      );
    }

    const showtime = await resolveBookingShowtime(
      record,
      this.repository,
      this.layoutProvider,
    );
    resolveBookingVisibility(record, showtime.cinemaId, context);

    const belongsToBooking =
      await this.repository.hasPaymentTransactionForBooking(
        record.id,
        paymentTransactionId,
      );
    if (!belongsToBooking) {
      throw new BookingsError(
        404,
        'PAYMENT_NOT_FOUND',
        'Không tìm thấy giao dịch thanh toán thuộc đơn đặt chỗ này.',
      );
    }

    const tx =
      await this.paymentServiceClient.getTransaction(paymentTransactionId);
    if (!tx) {
      throw new BookingsError(
        404,
        'PAYMENT_NOT_FOUND',
        'Không tìm thấy giao dịch thanh toán.',
      );
    }
    return tx;
  }

  async processPaymentCallback(options: {
    rawBody: string;
    timestampHeader: string | undefined;
    signatureHeader: string | undefined;
    body: unknown;
  }): Promise<PaymentCallbackAck['data']> {
    const sigCheck = verifyPaymentCallbackSignature({
      rawBody: options.rawBody,
      timestampHeader: options.timestampHeader,
      signatureHeader: options.signatureHeader,
      secret: this.paymentCallbackSecret,
    });

    if (!sigCheck.ok) {
      throw new BookingsError(
        401,
        'PAYMENT_SIGNATURE_INVALID',
        'Chữ ký hoặc dấu thời gian callback thanh toán không hợp lệ.',
        { reason: sigCheck.reason },
      );
    }

    const parsed = paymentCallbackPayloadSchema.safeParse(options.body);
    if (!parsed.success) {
      throw new BookingsError(
        400,
        'VALIDATION_ERROR',
        'Dữ liệu callback thanh toán không hợp lệ.',
        parsed.error.flatten(),
      );
    }

    const result = await this.repository.handlePaymentCallbackAtomic(
      parsed.data,
    );
    if (result.outcome === 'confirmed') {
      const booking = await this.repository.findBookingByIdOrCode(
        result.bookingRef,
      );
      const snapshot = booking?.showtimeSnapshot;
      if (booking && snapshot) {
        await this.seatEventBus?.publish({
          showtimeId: snapshot.showtimeId,
          changedSeats: booking.seats.map((seat) => ({
            seatId: seat.seatId,
            status: 'sold' as const,
          })),
          serverNowIso: booking.serverNow.toISOString(),
        });
      }
    }
    return result;
  }

  async refundBooking(
    idOrCode: string,
    input: AdminBookingRefundRequest,
    auth: { userId: string; role: string; cinemaIds: string[] },
  ): Promise<PaymentRefundResponse['data']> {
    if (auth.role !== 'admin' && auth.role !== 'manager') {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Chỉ quản trị viên hoặc quản lý rạp mới có quyền hoàn tiền.',
      );
    }

    const record = await this.repository.findBookingByIdOrCode(idOrCode);
    if (!record) {
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        `Không tìm thấy đơn đặt chỗ "${idOrCode}".`,
      );
    }

    const showtime = await resolveBookingShowtime(
      record,
      this.repository,
      this.layoutProvider,
    );
    if (
      auth.role === 'manager' &&
      !auth.cinemaIds.includes(showtime.cinemaId)
    ) {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền hoàn tiền cho đơn thuộc cụm rạp này.',
      );
    }

    if (!record.paymentTransactionRef) {
      throw new BookingsError(
        409,
        'PAYMENT_NOT_FOUND',
        'Đơn đặt chỗ chưa có giao dịch thanh toán để hoàn tiền.',
      );
    }

    const hasRefundState =
      record.refundStatus !== undefined && record.refundStatus !== 'none';
    if (record.status === 'pending_payment' && !hasRefundState) {
      throw new BookingsError(
        409,
        'REFUND_NOT_ALLOWED',
        'Đơn đặt chỗ chưa thanh toán nên không thể hoàn tiền.',
      );
    }

    const idempotencyKey = buildRefundIdempotencyKey(
      record.id,
      record.paymentTransactionRef,
    );
    const job = await this.repository.findRefundJob?.(
      record.id,
      record.paymentTransactionRef,
    );
    const result = await this.paymentServiceClient.refundTransaction(
      record.paymentTransactionRef,
      job
        ? { reason: job.reason, amountVnd: job.amountVnd }
        : { reason: input.reason },
      idempotencyKey,
    );
    const mappedStatus =
      result.data.status === 'succeeded' ? 'refunded' : result.data.status;
    await this.repository.updateBookingRefundProjection({
      bookingId: record.id,
      refundId: result.data.refundId,
      refundStatus: mappedStatus,
    });
    return result.data;
  }
}
