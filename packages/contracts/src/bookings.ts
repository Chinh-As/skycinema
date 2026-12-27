import { z } from 'zod';

const bookingSeatTypeSchema = z.enum(['standard', 'vip', 'couple']);

export const comboCatalogItemSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1),
  description: z.string().trim(),
  priceVnd: z.number().int().nonnegative(),
  isActive: z.boolean(),
});
export type ComboCatalogItem = z.infer<typeof comboCatalogItemSchema>;

export const bookingCombosResponseSchema = z.object({
  data: z.object({
    source: z.enum(['cinemas_api', 'seeded_fallback']),
    combos: z.array(comboCatalogItemSchema),
  }),
});
export type BookingCombosResponse = z.infer<typeof bookingCombosResponseSchema>;

/** Cinema-scoped combo catalog (`GET /bookings/combos?cinemaId=`). */
export const bookingCombosQuerySchema = z.strictObject({
  cinemaId: z.string().uuid('Mã rạp không hợp lệ.'),
});
export type BookingCombosQuery = z.infer<typeof bookingCombosQuerySchema>;

export const bookingComboItemSchema = comboCatalogItemSchema;
export type BookingComboItem = ComboCatalogItem;

export const cinemaBookingCombosResponseSchema = z.object({
  data: z.object({
    cinemaId: z.string().uuid(),
    combos: z.array(bookingComboItemSchema),
  }),
});
export type CinemaBookingCombosResponse = z.infer<
  typeof cinemaBookingCombosResponseSchema
>;

export const seatHoldDetailSeatSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  type: bookingSeatTypeSchema,
  isStudent: z.boolean().optional(),
  seatCount: z.union([z.literal(1), z.literal(2)]),
  unitPriceVnd: z.number().int().nonnegative(),
});
export type SeatHoldDetailSeat = z.infer<typeof seatHoldDetailSeatSchema>;

export const seatHoldDetailResponseSchema = z.object({
  data: z.object({
    holdId: z.string().uuid(),
    showtimeId: z.string().min(1),
    movieId: z.string().min(1),
    movieTitle: z.string().min(1),
    ageRating: z.string().min(1),
    formatLabel: z.string().min(1),
    cinemaId: z.string().min(1),
    cinemaName: z.string().min(1),
    roomName: z.string().min(1),
    startsAtIso: z.string().datetime({ offset: true }),
    seats: z.array(seatHoldDetailSeatSchema).min(1),
    seatsSubtotalVnd: z.number().int().nonnegative(),
    expiresAtIso: z.string().datetime({ offset: true }),
    serverNowIso: z.string().datetime({ offset: true }),
  }),
});
export type SeatHoldDetailResponse = z.infer<
  typeof seatHoldDetailResponseSchema
>;

export const createBookingComboInputSchema = z
  .object({
    comboId: z.string().trim().min(1, 'Mã combo không hợp lệ.'),
    quantity: z
      .number()
      .int('Số lượng combo phải là số nguyên.')
      .min(1, 'Số lượng combo tối thiểu là 1.')
      .max(10, 'Mỗi loại combo tối đa 10 phần.'),
  })
  .strict();
export type CreateBookingComboInput = z.infer<
  typeof createBookingComboInputSchema
>;

export const createBookingRequestSchema = z
  .object({
    holdId: z.string().uuid('Mã phiên giữ ghế không hợp lệ.'),
    customerName: z
      .string()
      .trim()
      .min(2, 'Họ tên phải có ít nhất 2 ký tự.')
      .max(120, 'Họ tên không vượt quá 120 ký tự.'),
    customerEmail: z
      .string()
      .trim()
      .email('Email không đúng định dạng.')
      .max(254, 'Email không vượt quá 254 ký tự.'),
    customerPhone: z
      .string()
      .trim()
      .regex(
        /^(\+84|0)\d{8,10}$/,
        'Số điện thoại không hợp lệ (ví dụ: 0901234567 hoặc +84901234567).',
      ),
    combos: z
      .array(createBookingComboInputSchema)
      .max(20, 'Tối đa 20 dòng combo.')
      .default([]),
  })
  .strict();
export type CreateBookingRequest = z.infer<typeof createBookingRequestSchema>;

export const bookingStatusSchema = z.enum([
  'pending_payment',
  'confirmed',
  'cancelled',
  'expired',
]);
export type BookingStatusDto = z.infer<typeof bookingStatusSchema>;

export const bookingVisibilitySchema = z.enum(['full', 'masked']);
export type BookingVisibilityDto = z.infer<typeof bookingVisibilitySchema>;

export const bookingTicketSchema = z.object({
  ticketCode: z.string().min(1),
  qrPayload: z.string().min(1),
  status: z.enum(['valid', 'used', 'voided']),
  issuedAtIso: z.string().datetime({ offset: true }),
  seatCode: z.string().min(1).optional(),
});
export type BookingTicketDto = z.infer<typeof bookingTicketSchema>;
export const ticketAdmissionSchema = bookingTicketSchema
  .extend({
    seatCode: z.string().min(1),
  })
  .strict();
export type TicketAdmissionDto = z.infer<typeof ticketAdmissionSchema>;
export const refundStatusSchema = z.enum([
  'none',
  'required',
  'pending',
  'failed',
  'refunded',
]);
export type RefundStatusDto = z.infer<typeof refundStatusSchema>;

export const bookingStatusHistoryItemSchema = z.object({
  fromStatus: bookingStatusSchema.nullable(),
  toStatus: bookingStatusSchema,
  reason: z.string().min(1),
  actorType: z.enum([
    'user',
    'guest',
    'staff',
    'admin',
    'system',
    'payment_callback',
  ]),
  createdAtIso: z.string().datetime({ offset: true }),
});
export type BookingStatusHistoryItemDto = z.infer<
  typeof bookingStatusHistoryItemSchema
>;

export const bookingSeatSnapshotSchema = z.object({
  seatId: z.string().min(1),
  seatCode: z.string().min(1),
  seatType: bookingSeatTypeSchema,
  isStudent: z.boolean().optional(),
  seatCount: z.union([z.literal(1), z.literal(2)]),
  unitPriceVnd: z.number().int().nonnegative(),
});
export type BookingSeatSnapshotDto = z.infer<typeof bookingSeatSnapshotSchema>;

export const bookingComboSnapshotSchema = z.object({
  comboId: z.string().min(1),
  comboName: z.string().min(1),
  quantity: z.number().int().positive(),
  unitPriceVnd: z.number().int().nonnegative(),
  lineTotalVnd: z.number().int().nonnegative(),
});
export type BookingComboSnapshotDto = z.infer<
  typeof bookingComboSnapshotSchema
>;

export const bookingDetailDataSchema = z.object({
  id: z.string().uuid(),
  bookingCode: z.string().min(6).max(64),
  status: bookingStatusSchema,
  visibility: bookingVisibilitySchema,
  showtime: z.object({
    showtimeId: z.string().min(1),
    movieId: z.string().min(1),
    movieTitle: z.string().min(1),
    ageRating: z.string().min(1),
    formatLabel: z.string().min(1),
    cinemaId: z.string().min(1),
    cinemaName: z.string().min(1),
    roomName: z.string().min(1),
    startsAtIso: z.string().datetime({ offset: true }),
  }),
  seats: z.array(bookingSeatSnapshotSchema).min(1),
  combos: z.array(bookingComboSnapshotSchema),
  seatsSubtotalVnd: z.number().int().nonnegative(),
  combosSubtotalVnd: z.number().int().nonnegative(),
  totalVnd: z.number().int().nonnegative(),
  holdExpiresAtIso: z.string().datetime({ offset: true }),
  confirmedAtIso: z.string().datetime({ offset: true }).nullable(),
  cancelledAtIso: z.string().datetime({ offset: true }).nullable(),
  expiredAtIso: z.string().datetime({ offset: true }).nullable(),
  serverNowIso: z.string().datetime({ offset: true }),
  createdAtIso: z.string().datetime({ offset: true }),
  canSimulatePayment: z.boolean().optional(),
  paymentTransactionRef: z.string().nullable(),
  customer: z.object({
    name: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    nameMasked: z.string().min(1),
    emailMasked: z.string().min(1),
    phoneMasked: z.string().min(1),
  }),
  tickets: z.array(ticketAdmissionSchema).max(8).optional(),
  ticket: bookingTicketSchema.nullable(),
  refundStatus: refundStatusSchema.optional(),
  refundAmountVnd: z.number().int().nonnegative().optional(),
  statusHistory: z.array(bookingStatusHistoryItemSchema),
});
export type BookingDetailData = z.infer<typeof bookingDetailDataSchema>;

export const bookingDetailResponseSchema = z.object({
  data: bookingDetailDataSchema,
});
export type BookingDetailResponse = z.infer<typeof bookingDetailResponseSchema>;

export const lookupBookingRequestSchema = z
  .object({
    bookingCode: z
      .string()
      .trim()
      .min(4, 'Vui lòng nhập mã đặt chỗ hợp lệ.')
      .max(64, 'Mã đặt chỗ không vượt quá 64 ký tự.'),
    email: z.string().trim().email('Email đặt vé không đúng định dạng.'),
  })
  .strict();
export type LookupBookingRequest = z.infer<typeof lookupBookingRequestSchema>;

export const lookupBookingSummarySchema = z.object({
  id: z.string().uuid(),
  bookingCode: z.string().min(6).max(64),
  status: bookingStatusSchema,
  showtimeId: z.string().min(1),
  movieTitle: z.string().min(1),
  cinemaName: z.string().min(1),
  roomName: z.string().min(1),
  startsAtIso: z.string().datetime({ offset: true }),
  seatCodes: z.array(z.string().min(1)).min(1),
  totalVnd: z.number().int().nonnegative(),
  holdExpiresAtIso: z.string().datetime({ offset: true }),
  customerNameMasked: z.string().min(1),
  customerEmailMasked: z.string().min(1),
  customerPhoneMasked: z.string().min(1),
});
export type LookupBookingSummary = z.infer<typeof lookupBookingSummarySchema>;

export const lookupBookingResponseSchema = z.object({
  data: lookupBookingSummarySchema,
});
export type LookupBookingResponse = z.infer<typeof lookupBookingResponseSchema>;

export const audienceTicketSchema = z.strictObject({
  ticketCode: z.string().min(1),
  bookingCode: z.string().min(1),
  customerName: z.string().min(1),
  seatCodes: z.array(z.string().min(1)).min(1),
  ticketStatus: z.enum(['valid', 'used', 'voided']),
  checkInStatus: z.enum(['not_checked_in', 'checked_in']),
  checkedInAtIso: z.string().datetime({ offset: true }).nullable(),
});
export type AudienceTicketDto = z.infer<typeof audienceTicketSchema>;
export const ticketValidationReasonSchema = z.enum([
  'TICKET_NOT_FOUND',
  'TICKET_INVALID',
  'PAYMENT_NOT_CONFIRMED',
  'TICKET_VOIDED',
  'ALREADY_USED',
  'WRONG_SHOWTIME',
  'WRONG_CINEMA',
]);
export const ticketValidationResponseSchema = z.object({
  data: z.discriminatedUnion('valid', [
    z.strictObject({
      valid: z.literal(true),
      reasonCode: z.null(),
      ticket: audienceTicketSchema.omit({
        checkInStatus: true,
        checkedInAtIso: true,
      }),
    }),
    z.strictObject({
      valid: z.literal(false),
      reasonCode: ticketValidationReasonSchema,
      ticket: audienceTicketSchema
        .omit({ checkInStatus: true, checkedInAtIso: true })
        .nullable(),
    }),
  ]),
});
export type TicketValidationResponse = z.infer<
  typeof ticketValidationResponseSchema
>;
export const confirmCheckInRequestSchema = z.strictObject({
  ticketCode: z.string().trim().min(1).max(64),
});
export const checkInResponseSchema = z.object({
  data: z.object({
    ticketCode: z.string().min(1),
    bookingCode: z.string().min(1),
    seatCodes: z.array(z.string().min(1)).min(1),
    checkInStatus: z.literal('checked_in'),
    checkedInAtIso: z.string().datetime({ offset: true }),
  }),
});
export type ConfirmCheckInRequest = z.infer<typeof confirmCheckInRequestSchema>;
export type CheckInResponse = z.infer<typeof checkInResponseSchema>;
export const bookingCancellationResponseSchema = z.strictObject({
  bookingId: z.string().uuid(),
  bookingStatus: z.literal('cancelled'),
  refundStatus: z.enum(['none', 'pending', 'failed', 'refunded']),
  refundAmountVnd: z.number().int().nonnegative(),
  refundId: z.string().uuid().nullable().optional(),
});
export type BookingCancellationResult = z.infer<
  typeof bookingCancellationResponseSchema
>;
export const bookingCancellationApiResponseSchema = z.strictObject({
  data: bookingCancellationResponseSchema,
});
export const staffShowtimeSchema = z.strictObject({
  showtimeId: z.string().min(1),
  cinemaId: z.string().min(1),
  cinemaName: z.string().min(1),
  roomName: z.string().min(1),
  movieTitle: z.string().min(1),
  startsAtIso: z.string().datetime({ offset: true }),
});
export type StaffShowtimeDto = z.infer<typeof staffShowtimeSchema>;
export const staffShowtimesResponseSchema = z.strictObject({
  data: z.array(staffShowtimeSchema),
});

export const staffBookingListQuerySchema = z.strictObject({
  query: z.string().trim().max(120).optional(),
  status: bookingStatusSchema.optional(),
  cinemaId: z.string().uuid().optional(),
});
export type StaffBookingListQuery = z.infer<typeof staffBookingListQuerySchema>;

export const staffBookingListItemSchema = z.strictObject({
  bookingId: z.string().uuid(),
  bookingCode: z.string().min(1),
  status: bookingStatusSchema,
  showtimeId: z.string().min(1),
  movieTitle: z.string().min(1),
  cinemaId: z.string().min(1),
  cinemaName: z.string().min(1),
  roomName: z.string().min(1),
  startsAtIso: z.string().datetime({ offset: true }),
  customerNameMasked: z.string().min(1),
  seats: z.array(
    z.strictObject({
      code: z.string().min(1),
      type: z.enum(['standard', 'vip', 'couple']),
      priceVnd: z.number().int().nonnegative(),
      isStudent: z.boolean().optional(),
      seatCount: z.union([z.literal(1), z.literal(2)]),
    }),
  ),
  totalVnd: z.number().int().nonnegative(),
  refundStatus: refundStatusSchema,
  refundAmountVnd: z.number().int().nonnegative(),
  checkInStatus: z.enum(['not_checked_in', 'checked_in']),
  statusHistory: z.array(
    z.strictObject({
      label: z.string().min(1),
      atIso: z.string().datetime({ offset: true }),
    }),
  ),
});
export type StaffBookingListItem = z.infer<typeof staffBookingListItemSchema>;

export const staffBookingListResponseSchema = z.strictObject({
  data: z.strictObject({
    bookings: z.array(staffBookingListItemSchema),
    cinemas: z.array(
      z.strictObject({
        cinemaId: z.string().min(1),
        name: z.string().min(1),
      }),
    ),
  }),
});
export const showtimeAudienceResponseSchema = z.strictObject({
  data: z.array(audienceTicketSchema),
});

export const userBookingListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  tab: z.enum(['all', 'upcoming', 'history']).default('all'),
});
export type UserBookingListQuery = z.infer<typeof userBookingListQuerySchema>;

export const userBookingListItemSchema = z.strictObject({
  bookingId: z.string().uuid(),
  bookingCode: z.string().min(6).max(64),
  status: bookingStatusSchema,
  showtimeId: z.string().min(1),
  movieTitle: z.string().min(1),
  cinemaId: z.string().min(1),
  cinemaName: z.string().min(1),
  roomName: z.string().min(1),
  startsAtIso: z.string().datetime({ offset: true }),
  seats: z.array(
    z.strictObject({
      code: z.string().min(1),
      type: bookingSeatTypeSchema,
      priceVnd: z.number().int().nonnegative(),
      isStudent: z.boolean().optional(),
      seatCount: z.union([z.literal(1), z.literal(2)]),
    }),
  ),
  totalVnd: z.number().int().nonnegative(),
  holdExpiresAtIso: z.string().datetime({ offset: true }).nullable(),
  createdAtIso: z.string().datetime({ offset: true }),
  refundStatus: refundStatusSchema,
  refundAmountVnd: z.number().int().nonnegative(),
});
export type UserBookingListItem = z.infer<typeof userBookingListItemSchema>;

export const userBookingListResponseSchema = z.strictObject({
  data: z.strictObject({
    bookings: z.array(userBookingListItemSchema),
    counts: z.strictObject({
      upcoming: z.number().int().nonnegative(),
      history: z.number().int().nonnegative(),
    }),
    pagination: z.strictObject({
      page: z.number().int().min(1),
      pageSize: z.number().int().min(1),
      total: z.number().int().nonnegative(),
      totalPages: z.number().int().min(1),
    }),
    serverNowIso: z.string().datetime({ offset: true }),
  }),
});
export type UserBookingListResponse = z.infer<
  typeof userBookingListResponseSchema
>;
