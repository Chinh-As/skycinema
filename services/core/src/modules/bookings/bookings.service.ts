import {
  paymentCallbackPayloadSchema,
  type BookingCombosResponse,
  type BookingDetailData,
  type BookingDetailResponse,
  type BookingVisibilityDto,
  type CreateBookingRequest,
  type CreateSeatHoldResponse,
  type LookupBookingSummary,
  type PaymentCallbackAck,
  type PaymentTransactionResponse,
  type ReleaseSeatHoldResponse,
  type SeatHoldDetailResponse,
  type SeatLayoutItem,
  type SeatMapItem,
  type SeatStatusDto,
  type ShowtimeLayout,
  type ShowtimeSeatsResponse,
} from '@skycinema/contracts';
import { verifyPaymentCallbackSignature } from '@skycinema/contracts/payment-signature';
import { env } from '../../config';
import { BookingsError } from './bookings.errors';
import {
  createDefaultComboCatalogProvider,
  type ComboCatalogProvider,
} from './combo-catalog-provider';
import type { BookingActor, BookingRequestContext } from './guest-session';
import {
  HttpPaymentServiceClient,
  type PaymentServiceClient,
} from './payment-client';
import { maskEmail, maskFullName, maskPhone } from './pii-masking';
import {
  ONLINE_SALES_CUTOFF_MS,
  type BookingDetailRecord,
  type BookingShowtimeSnapshot,
  type BookingsRepository,
} from './bookings.repository';
import type { SeatLayoutProvider } from './seat-layout-provider';

import { priceCombos } from './price-combos';

const MAX_SEAT_UNITS = 8;

function toShowtimeSnapshot(layout: ShowtimeLayout): BookingShowtimeSnapshot {
  return {
    showtimeId: layout.showtimeId,
    movieId: layout.movieId,
    movieTitle: layout.movieTitle,
    ageRating: layout.ageRating,
    formatLabel: layout.formatLabel,
    cinemaId: layout.cinemaId,
    cinemaName: layout.cinemaName,
    roomName: layout.roomName,
    startsAtIso: layout.startsAtIso,
  };
}

export function toBookingDetailData(
  record: BookingDetailRecord,
  showtime: BookingShowtimeSnapshot,
  visibility: BookingVisibilityDto,
): BookingDetailData {
  const nameMasked = maskFullName(record.customerName);
  const emailMasked = maskEmail(record.customerEmail);
  const phoneMasked = maskPhone(record.customerPhone);

  return {
    id: record.id,
    bookingCode: record.bookingCode,
    status: record.status,
    visibility,
    showtime: {
      showtimeId: showtime.showtimeId,
      movieId: showtime.movieId,
      movieTitle: showtime.movieTitle,
      ageRating: showtime.ageRating,
      formatLabel: showtime.formatLabel,
      cinemaId: showtime.cinemaId,
      cinemaName: showtime.cinemaName,
      roomName: showtime.roomName,
      startsAtIso: showtime.startsAtIso,
    },
    seats: record.seats.map((s) => ({ ...s })),
    combos: record.combos.map((c) => ({ ...c })),
    seatsSubtotalVnd: record.seatsSubtotalVnd,
    combosSubtotalVnd: record.combosSubtotalVnd,
    totalVnd: record.totalVnd,
    holdExpiresAtIso: record.holdExpiresAt.toISOString(),
    confirmedAtIso: record.confirmedAt?.toISOString() ?? null,
    cancelledAtIso: record.cancelledAt?.toISOString() ?? null,
    expiredAtIso: record.expiredAt?.toISOString() ?? null,
    serverNowIso: record.serverNow.toISOString(),
    createdAtIso: record.createdAt.toISOString(),
    paymentTransactionRef: record.paymentTransactionRef,
    customer: {
      name: visibility === 'full' ? record.customerName : null,
      email: visibility === 'full' ? record.customerEmail : null,
      phone: visibility === 'full' ? record.customerPhone : null,
      nameMasked,
      emailMasked,
      phoneMasked,
    },
    ticket: record.ticket ? { ...record.ticket } : null,
    statusHistory: record.statusHistory.map((h) => ({ ...h })),
  };
}

export class BookingsService {
  private readonly repository: BookingsRepository;
  private readonly layoutProvider: SeatLayoutProvider;
  private readonly comboCatalogProvider: ComboCatalogProvider;
  private readonly paymentServiceClient: PaymentServiceClient;
  private readonly paymentCallbackSecret: string;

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
  ) {
    this.repository = repository;
    this.layoutProvider = layoutProvider;
    this.comboCatalogProvider = comboCatalogProvider;
    this.paymentServiceClient = paymentServiceClient;
    this.paymentCallbackSecret = paymentCallbackSecret;
  }

  private isDirectBookingOwner(
    booking: BookingDetailRecord,
    context: BookingRequestContext,
  ): boolean {
    const userMatch =
      context.auth !== null &&
      booking.userId !== null &&
      booking.userId === context.auth.userId;
    const guestMatch =
      context.guestSessionHash !== null &&
      booking.guestSessionHash !== null &&
      booking.guestSessionHash === context.guestSessionHash;
    return userMatch || guestMatch;
  }

  private resolveBookingVisibility(
    booking: BookingDetailRecord,
    cinemaId: string,
    context: BookingRequestContext,
  ): BookingVisibilityDto {
    if (this.isDirectBookingOwner(booking, context)) {
      return 'full';
    }
    if (context.lookupBookingIds.includes(booking.id)) {
      return 'masked';
    }
    if (context.auth) {
      if (context.auth.role === 'admin') {
        return 'masked';
      }
      if (
        (context.auth.role === 'manager' || context.auth.role === 'staff') &&
        context.auth.cinemaIds.includes(cinemaId)
      ) {
        return 'masked';
      }
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền truy cập đơn đặt chỗ này.',
      );
    }
    if (context.guestSessionHash || context.lookupBookingIds.length > 0) {
      throw new BookingsError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền truy cập đơn đặt chỗ này.',
      );
    }
    throw new BookingsError(
      401,
      'UNAUTHORIZED',
      'Vui lòng đăng nhập hoặc tra cứu vé để xem đơn đặt chỗ này.',
    );
  }

  private async resolveBookingShowtime(
    record: BookingDetailRecord,
  ): Promise<BookingShowtimeSnapshot> {
    try {
      const provided = await this.layoutProvider.getShowtimeLayout(
        record.showtimeId,
      );
      if (provided) {
        return toShowtimeSnapshot(provided.layout);
      }
    } catch (err) {
      if (
        !(err instanceof BookingsError) ||
        err.code !== 'UPSTREAM_CINEMAS_UNAVAILABLE' ||
        (!record.showtimeSnapshot &&
          !this.repository.findHistoricalShowtimeSnapshot)
      ) {
        throw err;
      }
    }

    if (record.showtimeSnapshot) {
      return record.showtimeSnapshot;
    }

    if (this.repository.findHistoricalShowtimeSnapshot) {
      const historical = await this.repository.findHistoricalShowtimeSnapshot(
        record.showtimeId,
      );
      if (historical) {
        return historical;
      }
    }

    throw new BookingsError(
      404,
      'SHOWTIME_NOT_FOUND',
      `Không tìm thấy suất chiếu "${record.showtimeId}".`,
    );
  }

  async getShowtimeSeatMap(
    showtimeId: string,
    actor: BookingActor | null,
  ): Promise<ShowtimeSeatsResponse['data']> {
    const provided = await this.layoutProvider.getShowtimeLayout(showtimeId);
    if (!provided) {
      throw new BookingsError(
        404,
        'SHOWTIME_NOT_FOUND',
        `Không tìm thấy suất chiếu "${showtimeId}".`,
      );
    }

    const { layout, source } = provided;
    const occupancy = await this.repository.getActiveOccupanciesForShowtime(
      showtimeId,
      actor,
    );

    const myHeldSet = new Set(occupancy.activeHold?.seatIds ?? []);
    const startsAtMs = Date.parse(layout.startsAtIso);
    const onlineBookingClosed =
      !Number.isNaN(startsAtMs) &&
      startsAtMs - occupancy.serverNow.getTime() <= ONLINE_SALES_CUTOFF_MS;

    const seats: SeatMapItem[] = layout.seats.map((seat) => {
      let status: SeatStatusDto = 'available';
      if (occupancy.soldSeatIds.has(seat.id)) {
        status = 'sold';
      } else if (seat.isAvailable === false) {
        status = 'unavailable';
      } else if (myHeldSet.has(seat.id)) {
        status = 'held_by_me';
      } else if (occupancy.heldByOtherSeatIds.has(seat.id)) {
        status = 'held_by_other';
      }
      return {
        ...seat,
        status,
      };
    });

    return {
      ...layout,
      onlineBookingClosed,
      serverNowIso: occupancy.serverNow.toISOString(),
      layoutSource: source,
      seats,
      activeHold: occupancy.activeHold,
    };
  }

  async holdSeats(
    showtimeId: string,
    rawSeatIds: readonly string[],
    actor: BookingActor,
  ): Promise<CreateSeatHoldResponse['data']> {
    const provided = await this.layoutProvider.getShowtimeLayout(showtimeId);
    if (!provided) {
      throw new BookingsError(
        404,
        'SHOWTIME_NOT_FOUND',
        `Không tìm thấy suất chiếu "${showtimeId}".`,
      );
    }

    const { layout } = provided;
    const uniqueSeatIds = Array.from(new Set(rawSeatIds));
    const seatById = new Map(layout.seats.map((s) => [s.id, s]));

    const selectedSeats: SeatLayoutItem[] = [];
    for (const seatId of uniqueSeatIds) {
      const seat = seatById.get(seatId);
      if (!seat) {
        throw new BookingsError(
          400,
          'INVALID_SEAT_SELECTION',
          `Ghế "${seatId}" không tồn tại trong suất chiếu này.`,
        );
      }
      if (seat.isAvailable === false) {
        throw new BookingsError(
          409,
          'SEAT_UNAVAILABLE',
          `Ghế "${seat.code}" hiện không khả dụng (đang bảo trì hoặc tạm khóa).`,
          {
            unavailableSeatIds: [seat.id],
            unavailableSeatCodes: [seat.code],
          },
        );
      }
      selectedSeats.push(seat);
    }

    // Enforce whole couple-pair selection if a pairId spans multiple seat records
    const selectedSet = new Set(uniqueSeatIds);
    const seatsByPair = new Map<string, SeatLayoutItem[]>();
    for (const seat of layout.seats) {
      if (seat.pairId) {
        const list = seatsByPair.get(seat.pairId) ?? [];
        list.push(seat);
        seatsByPair.set(seat.pairId, list);
      }
    }

    for (const seat of selectedSeats) {
      if (seat.pairId) {
        const pairMembers = seatsByPair.get(seat.pairId) ?? [];
        const hasMissingHalf = pairMembers.some(
          (member) => !selectedSet.has(member.id),
        );
        if (hasMissingHalf) {
          throw new BookingsError(
            400,
            'COUPLE_SEAT_INCOMPLETE',
            `Ghế đôi (${seat.code}) phải được chọn trọn cặp.`,
          );
        }
      }
    }

    const totalUnits = selectedSeats.reduce(
      (sum, seat) => sum + seat.seatCount,
      0,
    );
    if (totalUnits > MAX_SEAT_UNITS) {
      throw new BookingsError(
        400,
        'SEAT_LIMIT_EXCEEDED',
        `Tối đa ${MAX_SEAT_UNITS} chỗ mỗi lượt đặt (ghế đôi tính 2 chỗ).`,
      );
    }

    const startsAt = new Date(layout.startsAtIso);
    const hold = await this.repository.createOrReplaceHoldAtomic({
      showtimeId,
      startsAt,
      actor,
      seats: selectedSeats,
    });

    return {
      holdId: hold.holdId,
      showtimeId: hold.showtimeId,
      seatIds: hold.seatIds,
      seatCodes: hold.seatCodes,
      expiresAtIso: hold.expiresAt.toISOString(),
      serverNowIso: hold.serverNow.toISOString(),
      subtotalVnd: hold.subtotalVnd,
    };
  }

  async releaseHold(
    holdId: string,
    actor: BookingActor | null,
  ): Promise<ReleaseSeatHoldResponse['data']> {
    return this.repository.releaseHold(holdId, actor);
  }

  async getSeatHoldDetail(
    holdId: string,
    context: BookingRequestContext,
  ): Promise<SeatHoldDetailResponse['data']> {
    const hold = await this.repository.getHoldById(holdId, context);
    const provided = await this.layoutProvider.getShowtimeLayout(
      hold.showtimeId,
    );
    if (!provided) {
      throw new BookingsError(
        404,
        'SHOWTIME_NOT_FOUND',
        `Không tìm thấy suất chiếu "${hold.showtimeId}".`,
      );
    }

    const { layout } = provided;
    return {
      holdId: hold.holdId,
      showtimeId: hold.showtimeId,
      movieId: layout.movieId,
      movieTitle: layout.movieTitle,
      ageRating: layout.ageRating,
      formatLabel: layout.formatLabel,
      cinemaId: layout.cinemaId,
      cinemaName: layout.cinemaName,
      roomName: layout.roomName,
      startsAtIso: layout.startsAtIso,
      seats: hold.seats.map((s) => ({
        id: s.seatId,
        code: s.seatCode,
        type: s.seatType,
        seatCount: s.seatCount,
        unitPriceVnd: s.unitPriceVnd,
      })),
      seatsSubtotalVnd: hold.seatsSubtotalVnd,
      expiresAtIso: hold.expiresAt.toISOString(),
      serverNowIso: hold.serverNow.toISOString(),
    };
  }

  async listBookingCombos(): Promise<BookingCombosResponse['data']> {
    return this.comboCatalogProvider.listActiveCombos();
  }

  async createBooking(
    input: CreateBookingRequest,
    context: BookingRequestContext,
  ): Promise<BookingDetailResponse['data']> {
    if (!context.auth && !context.guestSessionHash) {
      throw new BookingsError(
        401,
        'UNAUTHORIZED',
        'Vui lòng giữ ghế hoặc đăng nhập trước khi tạo đặt chỗ.',
      );
    }

    const hold = await this.repository.getHoldById(input.holdId, context);
    const provided = await this.layoutProvider.getShowtimeLayout(
      hold.showtimeId,
    );
    if (!provided) {
      throw new BookingsError(
        404,
        'SHOWTIME_NOT_FOUND',
        `Không tìm thấy suất chiếu "${hold.showtimeId}".`,
      );
    }

    // Canonical screenings use the cinema's locked prices inside the booking transaction.
    const real = provided.source === 'cinemas_api';
    const comboLines = real
      ? []
      : priceCombos(
          input.combos,
          (await this.comboCatalogProvider.listActiveCombos()).combos,
        );

    const showtimeSnapshot = toShowtimeSnapshot(provided.layout);
    const record = await this.repository.createBookingFromHold({
      holdId: input.holdId,
      startsAt: new Date(provided.layout.startsAtIso),
      showtimeSnapshot,
      context,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      customerPhone: input.customerPhone,
      combos: comboLines,
      cinemaSelections: real ? input.combos : undefined,
    });

    return toBookingDetailData(record, showtimeSnapshot, 'full');
  }

  async getBookingDetail(
    idOrCode: string,
    context: BookingRequestContext,
  ): Promise<BookingDetailResponse['data']> {
    const record = await this.repository.findBookingByIdOrCode(idOrCode);
    if (!record) {
      throw new BookingsError(
        404,
        'BOOKING_NOT_FOUND',
        `Không tìm thấy đơn đặt chỗ "${idOrCode}".`,
      );
    }

    const showtime = await this.resolveBookingShowtime(record);
    const visibility = this.resolveBookingVisibility(
      record,
      showtime.cinemaId,
      context,
    );
    return {
      ...toBookingDetailData(record, showtime, visibility),
      canSimulatePayment:
        this.simulationEnabled() &&
        this.isDirectBookingOwner(record, context) &&
        record.status === 'pending_payment' &&
        !!record.paymentTransactionRef,
    };
  }

  async lookupGuestBooking(
    bookingCode: string,
    email: string,
  ): Promise<{ bookingId: string; summary: LookupBookingSummary }> {
    const record = await this.repository.lookupBookingByCodeAndEmail(
      bookingCode,
      email,
    );
    if (!record) {
      throw new BookingsError(
        404,
        'BOOKING_LOOKUP_FAILED',
        'Không tìm thấy đơn đặt chỗ khớp với mã đặt chỗ và email đã nhập.',
      );
    }

    const showtime = await this.resolveBookingShowtime(record);

    return {
      bookingId: record.id,
      summary: {
        id: record.id,
        bookingCode: record.bookingCode,
        status: record.status,
        showtimeId: record.showtimeId,
        movieTitle: showtime.movieTitle,
        cinemaName: showtime.cinemaName,
        roomName: showtime.roomName,
        startsAtIso: showtime.startsAtIso,
        seatCodes: record.seats.map((s) => s.seatCode),
        totalVnd: record.totalVnd,
        holdExpiresAtIso: record.holdExpiresAt.toISOString(),
        customerNameMasked: maskFullName(record.customerName),
        customerEmailMasked: maskEmail(record.customerEmail),
        customerPhoneMasked: maskPhone(record.customerPhone),
      },
    };
  }

  private simulationEnabled() {
    return (
      env.PAYMENT_SIMULATION_ENABLED === 'true' &&
      env.PAYMENT_CALLBACK_ENABLED === 'true'
    );
  }
  async simulatePayment(
    id: string,
    txId: string,
    status: 'succeeded' | 'failed',
    context: BookingRequestContext,
  ) {
    if (
      !this.simulationEnabled() ||
      !this.paymentServiceClient.simulateTransaction
    )
      throw new BookingsError(
        404,
        'PAYMENT_NOT_FOUND',
        'Chức năng mô phỏng đang tắt.',
      );
    const record = await this.requirePayableBooking(id, context);
    if (record.paymentTransactionRef !== txId)
      throw new BookingsError(
        404,
        'PAYMENT_NOT_FOUND',
        'Không tìm thấy giao dịch hiện tại.',
      );
    await this.paymentServiceClient.simulateTransaction(txId, status);
  }
  private async requirePayableBooking(
    idOrCode: string,
    context: BookingRequestContext,
  ) {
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

    if (!this.isDirectBookingOwner(record, context)) {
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

    return record;
  }
  async createPaymentTransaction(
    idOrCode: string,
    context: BookingRequestContext,
  ): Promise<{ fresh: boolean; response: PaymentTransactionResponse }> {
    const record = await this.requirePayableBooking(idOrCode, context);
    let existingStatus: string | null = null;
    if (record.paymentTransactionRef) {
      const existingTx = await this.paymentServiceClient.getTransaction(
        record.paymentTransactionRef,
      );
      if (existingTx) {
        existingStatus = existingTx.data.status;
        if (existingStatus === 'pending') {
          return { fresh: false, response: existingTx };
        }
      }
    }

    const failedEvents = await this.repository.countFailedPaymentEvents(
      record.id,
    );
    const attemptNo =
      existingStatus === 'failed' || existingStatus === 'expired'
        ? Math.max(2, failedEvents + 2)
        : failedEvents + 1;
    const idempotencyKey =
      attemptNo === 1
        ? `tx-init:${record.bookingCode}`
        : `tx-init:${record.bookingCode}:${attemptNo}`;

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

    const showtime = await this.resolveBookingShowtime(record);
    this.resolveBookingVisibility(record, showtime.cinemaId, context);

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

    return this.repository.handlePaymentCallbackAtomic(parsed.data);
  }
}
