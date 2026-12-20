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
  SeatHoldDetailResponse,
  ShowtimeSeatsResponse,
} from '@skycinema/contracts';
import { env } from '../../config';
import { BookingCheckoutService } from './booking-checkout.service';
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
  ): Promise<CreateSeatHoldResponse['data']> {
    return this.seatHolds.holdSeats(showtimeId, rawSeatIds, actor);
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

  getBookingDetail(
    idOrCode: string,
    context: BookingRequestContext,
  ): Promise<BookingDetailResponse['data']> {
    return this.lookup.getBookingDetail(idOrCode, context);
  }

  lookupGuestBooking(
    bookingCode: string,
    email: string,
  ): Promise<{ bookingId: string; summary: LookupBookingSummary }> {
    return this.lookup.lookupGuestBooking(bookingCode, email);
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
}
