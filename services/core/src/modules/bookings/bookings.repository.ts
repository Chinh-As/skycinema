import type { Knex } from 'knex';
import type {
  PaymentCallbackAck,
  PaymentCallbackPayload,
} from '@skycinema/contracts';
import type { BookingActor, BookingRequestContext } from './guest-session';
import * as holdsRepo from './bookings-holds.repository';
import * as checkoutRepo from './bookings-checkout.repository';
import * as paymentsRepo from './bookings-payments.repository';
import { updateBookingRefundProjection as persistRefundProjection } from './booking-cancellation.repository';
import type {
  BookingDetailRecord,
  BookingShowtimeSnapshot,
  BookingsRepository,
  CreateBookingFromHoldInput,
  CreateHoldInput,
  CreateHoldResult,
  HoldDetailRecord,
  ReleaseHoldResult,
  ShowtimeOccupancySnapshot,
  UserBookingsListResult,
} from './bookings.repository.types';

export * from './bookings.repository.types';

export class PgBookingsRepository implements BookingsRepository {
  private readonly db: Knex;

  constructor(db: Knex) {
    this.db = db;
  }
  async findRefundJob(bookingId: string, paymentTransactionId: string) {
    const job = await this.db('core_refund_jobs')
      .where({
        booking_id: bookingId,
        payment_transaction_id: paymentTransactionId,
      })
      .first<{
        reason: import('@skycinema/contracts').RefundReason;
        amount_vnd: number;
      }>('reason', 'amount_vnd');
    return job
      ? { reason: job.reason, amountVnd: Number(job.amount_vnd) }
      : null;
  }

  getActiveOccupanciesForShowtime(
    showtimeId: string,
    actor: BookingActor | null,
  ): Promise<ShowtimeOccupancySnapshot> {
    return holdsRepo.getActiveOccupanciesForShowtime(
      this.db,
      showtimeId,
      actor,
    );
  }

  createOrReplaceHoldAtomic(input: CreateHoldInput): Promise<CreateHoldResult> {
    return holdsRepo.createOrReplaceHoldAtomic(this.db, input);
  }

  releaseHold(
    holdId: string,
    actor: BookingActor | null,
  ): Promise<ReleaseHoldResult> {
    return holdsRepo.releaseHold(this.db, holdId, actor);
  }

  getHoldById(
    holdId: string,
    context: BookingRequestContext,
  ): Promise<HoldDetailRecord> {
    return holdsRepo.getHoldById(this.db, holdId, context);
  }

  createBookingFromHold(
    input: CreateBookingFromHoldInput,
  ): Promise<BookingDetailRecord> {
    return checkoutRepo.createBookingFromHold(this.db, input);
  }

  findBookingByIdOrCode(idOrCode: string): Promise<BookingDetailRecord | null> {
    return checkoutRepo.findBookingByIdOrCode(this.db, idOrCode);
  }

  lookupBookingByCodeAndEmail(
    bookingCode: string,
    email: string,
  ): Promise<BookingDetailRecord | null> {
    return checkoutRepo.lookupBookingByCodeAndEmail(
      this.db,
      bookingCode,
      email,
    );
  }

  listBookingsByUserId(
    userId: string,
    options?: { limit?: number },
  ): Promise<UserBookingsListResult> {
    return checkoutRepo.listBookingsByUserId(this.db, userId, options);
  }

  findHistoricalShowtimeSnapshot(
    showtimeId: string,
  ): Promise<BookingShowtimeSnapshot | null> {
    return checkoutRepo.findHistoricalShowtimeSnapshot(this.db, showtimeId);
  }

  setPaymentTransactionRef(bookingId: string, txId: string): Promise<void> {
    return paymentsRepo.setPaymentTransactionRef(this.db, bookingId, txId);
  }

  countFailedPaymentEvents(bookingId: string): Promise<number> {
    return paymentsRepo.countFailedPaymentEvents(this.db, bookingId);
  }

  hasPaymentTransactionForBooking(
    bookingId: string,
    txId: string,
  ): Promise<boolean> {
    return paymentsRepo.hasPaymentTransactionForBooking(
      this.db,
      bookingId,
      txId,
    );
  }

  handlePaymentCallbackAtomic(
    payload: PaymentCallbackPayload,
  ): Promise<PaymentCallbackAck['data']> {
    return paymentsRepo.handlePaymentCallbackAtomic(this.db, payload);
  }

  updateBookingRefundProjection(input: {
    bookingId: string;
    refundId: string | null;
    refundStatus: 'pending' | 'failed' | 'refunded';
  }): Promise<void> {
    return persistRefundProjection(this.db, input);
  }
}
