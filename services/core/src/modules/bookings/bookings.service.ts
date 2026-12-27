import type {
  AdminBookingRefundRequest,
  BookingCombosResponse,
  BookingDetailResponse,
  CreateBookingRequest,
  CreateSeatHoldResponse,
  LookupBookingSummary,
  PaymentCallbackAck,
  PaymentRefundResponse,
  PaymentTransactionResponse,
  ReleaseSeatHoldResponse,
  StaffBookingListQuery,
  SeatHoldDetailResponse,
  ShowtimeSeatsResponse,
  UserBookingListQuery,
  UserBookingListResponse,
} from '@skycinema/contracts';
import type { Knex } from 'knex';
import { env } from '../../config';
import { BookingCheckoutService } from './booking-checkout.service';
import { BookingCancellationService } from './booking-cancellation.service';
import { BookingAudienceService } from './booking-audience.service';
import { BookingCheckInService } from './booking-checkin.service';
import { toBookingDetailData } from './booking-helpers';
import { BookingLookupService } from './booking-lookup.service';
import { BookingPaymentService } from './booking-payment.service';
import type { BookingsRepository } from './bookings.repository';
import {
  createDefaultComboCatalogProvider,
  type ComboCatalogProvider,
} from './combo-catalog-provider';
import type { BookingActor, BookingRequestContext } from './guest-session';
import {
  HttpPaymentServiceClient,
  type PaymentServiceClient,
} from './payment-client';
import { SeatHoldService } from './seat-hold.service';
import type { SeatLayoutProvider } from './seat-layout-provider';
import type { SeatEventBus } from './seat-stream';

export { toBookingDetailData };

export class BookingsService {
  private readonly seatHolds: SeatHoldService;
  private readonly cancellation: BookingCancellationService;
  private readonly audience: BookingAudienceService;
  private readonly checkIn: BookingCheckInService;
  private readonly checkout: BookingCheckoutService;
  private readonly lookup: BookingLookupService;
  private readonly payments: BookingPaymentService;

  constructor(
    repository: BookingsRepository,
    layoutProvider: SeatLayoutProvider,
    comboCatalogProvider: ComboCatalogProvider = createDefaultComboCatalogProvider(),
    paymentServiceClient: PaymentServiceClient = new HttpPaymentServiceClient({
      baseUrl: env.PAYMENT_API_BASE_URL,
      secret: env.PAYMENT_SERVICE_SECRET,
      timeoutMs: env.PAYMENT_REQUEST_TIMEOUT_MS,
    }),
    paymentCallbackSecret: string = env.PAYMENT_CALLBACK_SECRET,
    seatEventBus?: SeatEventBus,
    database?: Knex,
  ) {
    this.seatHolds = new SeatHoldService(
      repository,
      layoutProvider,
      seatEventBus,
    );
    this.checkout = new BookingCheckoutService(
      repository,
      layoutProvider,
      comboCatalogProvider,
    );
    this.lookup = new BookingLookupService(repository, layoutProvider);
    this.payments = new BookingPaymentService(
      repository,
      layoutProvider,
      paymentServiceClient,
      paymentCallbackSecret,
      seatEventBus,
    );
    if (!database)
      throw new Error('BookingsService requires Core database access');
    this.cancellation = new BookingCancellationService(
      database,
      repository,
      layoutProvider,
      paymentServiceClient,
      paymentCallbackSecret,
      seatEventBus,
    );
    this.audience = new BookingAudienceService(database, layoutProvider);
    this.checkIn = new BookingCheckInService(database, layoutProvider);
  }

  getShowtimeSeatMap(
    showtimeId: string,
    actor: BookingActor | null,
  ): Promise<ShowtimeSeatsResponse['data']> {
    return this.seatHolds.getShowtimeSeatMap(showtimeId, actor);
  }

  holdSeats(
    showtimeId: string,
    rawSeatIds: readonly string[],
    actor: BookingActor,
    expectedTicketCount?: number,
    studentSeatIds?: string[],
  ): Promise<CreateSeatHoldResponse['data']> {
    return this.seatHolds.holdSeats(
      showtimeId,
      rawSeatIds,
      actor,
      expectedTicketCount,
      studentSeatIds,
    );
  }

  releaseHold(
    holdId: string,
    actor: BookingActor | null,
  ): Promise<ReleaseSeatHoldResponse['data']> {
    return this.seatHolds.releaseHold(holdId, actor);
  }

  getSeatHoldDetail(
    holdId: string,
    context: BookingRequestContext,
  ): Promise<SeatHoldDetailResponse['data']> {
    return this.seatHolds.getSeatHoldDetail(holdId, context);
  }

  listBookingCombos(
    cinemaId: string,
  ): Promise<BookingCombosResponse['data'] & { cinemaId: string }> {
    return this.checkout.listBookingCombos(cinemaId);
  }

  createBooking(
    input: CreateBookingRequest,
    context: BookingRequestContext,
  ): Promise<BookingDetailResponse['data']> {
    return this.checkout.createBooking(input, context);
  }

  async getBookingDetail(
    idOrCode: string,
    context: BookingRequestContext,
  ): Promise<BookingDetailResponse['data']> {
    const detail = await this.lookup.getBookingDetail(idOrCode, context);
    return {
      ...detail,
      canSimulatePayment:
        detail.visibility === 'full' &&
        detail.status === 'pending_payment' &&
        Boolean(detail.paymentTransactionRef) &&
        Date.parse(detail.holdExpiresAtIso) > Date.parse(detail.serverNowIso) &&
        this.payments.simulationEnabled,
    };
  }

  lookupGuestBooking(
    bookingCode: string,
    email: string,
  ): Promise<{ bookingId: string; summary: LookupBookingSummary }> {
    return this.lookup.lookupGuestBooking(bookingCode, email);
  }

  listUserBookings(
    userId: string,
    query: UserBookingListQuery,
  ): Promise<UserBookingListResponse['data']> {
    return this.lookup.listUserBookings(userId, query);
  }

  createPaymentTransaction(
    idOrCode: string,
    context: BookingRequestContext,
  ): Promise<{ fresh: boolean; response: PaymentTransactionResponse }> {
    return this.payments.createPaymentTransaction(idOrCode, context);
  }

  simulatePayment(
    id: string,
    txId: string,
    status: 'succeeded' | 'failed',
    context: BookingRequestContext,
  ): Promise<void> {
    return this.payments.simulatePayment(id, txId, status, context);
  }

  getPaymentTransaction(
    idOrCode: string,
    paymentTransactionId: string,
    context: BookingRequestContext,
  ): Promise<PaymentTransactionResponse> {
    return this.payments.getPaymentTransaction(
      idOrCode,
      paymentTransactionId,
      context,
    );
  }

  processPaymentCallback(options: {
    rawBody: string;
    timestampHeader: string | undefined;
    signatureHeader: string | undefined;
    body: unknown;
  }): Promise<PaymentCallbackAck['data']> {
    return this.payments.processPaymentCallback(options);
  }

  refundBooking(
    idOrCode: string,
    input: AdminBookingRefundRequest,
    auth: { userId: string; role: string; cinemaIds: string[] },
  ): Promise<PaymentRefundResponse['data']> {
    return this.payments.refundBooking(idOrCode, input, auth);
  }

  cancelBooking(idOrCode: string, context: BookingRequestContext) {
    return this.cancellation.cancelBooking(idOrCode, context);
  }

  cancelBookingAsStaff(idOrCode: string, context: BookingRequestContext) {
    return this.cancellation.cancelBooking(idOrCode, context, {
      allowStaff: true,
    });
  }

  retryBookingRefund(idOrCode: string, context: BookingRequestContext) {
    return this.cancellation.retryRefund(idOrCode, context);
  }

  retryBookingRefundAsStaff(idOrCode: string, context: BookingRequestContext) {
    return this.cancellation.retryRefund(idOrCode, context, {
      allowStaff: true,
    });
  }

  processRefundCallback(options: {
    rawBody: string;
    timestampHeader: string | undefined;
    signatureHeader: string | undefined;
    body: unknown;
  }) {
    return this.cancellation.processRefundCallback(options);
  }

  getStaffShowtimes(auth: import('../auth/types').AuthenticatedUser | null) {
    return this.audience.getStaffShowtimes(auth);
  }

  getStaffBookings(
    query: StaffBookingListQuery,
    auth: import('../auth/types').AuthenticatedUser | null,
  ) {
    return this.audience.getStaffBookings(query, auth);
  }

  getShowtimeAudience(
    showtimeId: string,
    auth: import('../auth/types').AuthenticatedUser | null,
  ) {
    return this.audience.getAudience(showtimeId, auth);
  }

  validateStaffTicket(
    showtimeId: string,
    ticketCode: string,
    auth: import('../auth/types').AuthenticatedUser | null,
  ) {
    return this.checkIn.validateTicket(showtimeId, ticketCode, auth);
  }

  confirmStaffCheckIn(
    showtimeId: string,
    ticketCode: string,
    auth: import('../auth/types').AuthenticatedUser | null,
  ) {
    return this.checkIn.confirmCheckIn(showtimeId, ticketCode, auth);
  }
}
