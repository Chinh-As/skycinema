import { randomBytes } from 'node:crypto';
import type {
  BookingStatusDto,
  BookingTicketDto,
  CreateBookingRequest,
  PaymentCallbackAck,
  PaymentCallbackPayload,
  SeatHoldSummary,
  SeatLayoutItem,
} from '@skycinema/contracts';
import type { BookingActor, BookingRequestContext } from './guest-session';

export const HOLD_DURATION_MS = 5 * 60_000;
export const ONLINE_SALES_CUTOFF_MS = 15 * 60_000;

export interface ShowtimeOccupancySnapshot {
  serverNow: Date;
  soldSeatIds: Set<string>;
  heldByOtherSeatIds: Set<string>;
  activeHold: SeatHoldSummary | null;
}

export interface CreateHoldInput {
  verifyLayout?: boolean;
  studentSeatIds?: readonly string[];
  showtimeId: string;
  startsAt: Date;
  actor: BookingActor;
  seats: readonly SeatLayoutItem[];
}

export interface CreateHoldResult {
  holdId: string;
  showtimeId: string;
  seatIds: string[];
  seatCodes: string[];
  expiresAt: Date;
  serverNow: Date;
  subtotalVnd: number;
  /** Seats freed by replacing the actor's previous active hold. */
  releasedSeatIds?: string[];
}

export interface ReleaseHoldResult {
  released: true;
  holdId: string;
  status: 'released' | 'expired';
  showtimeId?: string;
  seatIds?: string[];
}

export interface HoldDetailItemRecord {
  seatId: string;
  seatCode: string;
  seatType: 'standard' | 'vip' | 'couple';
  isStudent?: boolean;
  seatCount: 1 | 2;
  unitPriceVnd: number;
}

export interface HoldDetailRecord {
  holdId: string;
  showtimeId: string;
  seats: HoldDetailItemRecord[];
  seatsSubtotalVnd: number;
  expiresAt: Date;
  serverNow: Date;
}

export interface CreateBookingComboLineInput {
  comboId: string;
  comboName: string;
  quantity: number;
  unitPriceVnd: number;
}

export interface BookingShowtimeSnapshot {
  showtimeId: string;
  movieId: string;
  movieTitle: string;
  ageRating: string;
  formatLabel: string;
  cinemaId: string;
  cinemaName: string;
  roomName: string;
  startsAtIso: string;
}

export interface CreateBookingFromHoldInput {
  holdId: string;
  startsAt: Date;
  showtimeSnapshot: BookingShowtimeSnapshot;
  context: BookingRequestContext;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  combos: readonly CreateBookingComboLineInput[];
  cinemaSelections?: CreateBookingRequest['combos'];
}

export interface BookingDetailRecord {
  id: string;
  bookingCode: string;
  showtimeId: string;
  showtimeSnapshot: BookingShowtimeSnapshot | null;
  userId: string | null;
  guestSessionHash: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  seatsSubtotalVnd: number;
  combosSubtotalVnd: number;
  totalVnd: number;
  status: BookingStatusDto;
  holdExpiresAt: Date;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  expiredAt: Date | null;
  createdAt: Date;
  serverNow: Date;
  paymentTransactionRef: string | null;
  seats: Array<{
    seatId: string;
    seatCode: string;
    seatType: 'standard' | 'vip' | 'couple';
    isStudent?: boolean;
    seatCount: 1 | 2;
    unitPriceVnd: number;
  }>;
  combos: Array<{
    comboId: string;
    comboName: string;
    quantity: number;
    unitPriceVnd: number;
    lineTotalVnd: number;
  }>;
  ticket: BookingTicketDto | null;
  tickets?: Array<BookingTicketDto & { seatCode: string }>;
  refundStatus?: 'none' | 'required' | 'pending' | 'failed' | 'refunded';
  refundAmountVnd?: number;
  statusHistory: Array<{
    fromStatus: BookingStatusDto | null;
    toStatus: BookingStatusDto;
    reason: string;
    actorType:
      'user' | 'guest' | 'staff' | 'admin' | 'system' | 'payment_callback';
    createdAtIso: string;
  }>;
}

export interface AudienceTicketRecord {
  ticketCode: string;
  bookingCode: string;
  customerName: string;
  seatCodes: string[];
  ticketStatus: 'valid' | 'used' | 'voided';
  checkInStatus: 'not_checked_in' | 'checked_in';
  checkedInAtIso: string | null;
}

export interface TicketValidationRecord {
  valid: boolean;
  reasonCode: string | null;
  ticket: AudienceTicketRecord | null;
}

export interface ConfirmedCheckInRecord {
  ticketCode: string;
  bookingCode: string;
  seatCodes: string[];
  checkInStatus: 'checked_in';
  checkedInAtIso: string;
}

export interface UserBookingSummaryRecord {
  id: string;
  bookingCode: string;
  showtimeId: string;
  showtimeSnapshot: BookingShowtimeSnapshot | null;
  status: BookingStatusDto;
  totalVnd: number;
  holdExpiresAt: Date;
  createdAt: Date;
  refundStatus: 'none' | 'required' | 'pending' | 'failed' | 'refunded';
  refundAmountVnd: number;
  seats: Array<{
    seatCode: string;
    seatType: 'standard' | 'vip' | 'couple';
    isStudent?: boolean;
    seatCount: 1 | 2;
    unitPriceVnd: number;
  }>;
}

export interface UserBookingsListResult {
  bookings: UserBookingSummaryRecord[];
  serverNow: Date;
}

export interface BookingsRepository {
  getActiveOccupanciesForShowtime(
    showtimeId: string,
    actor: BookingActor | null,
  ): Promise<ShowtimeOccupancySnapshot>;

  createOrReplaceHoldAtomic(input: CreateHoldInput): Promise<CreateHoldResult>;

  getHoldById(
    holdId: string,
    context: BookingRequestContext,
  ): Promise<HoldDetailRecord>;

  releaseHold(
    holdId: string,
    actor: BookingActor | null,
  ): Promise<ReleaseHoldResult>;

  createBookingFromHold(
    input: CreateBookingFromHoldInput,
  ): Promise<BookingDetailRecord>;

  findBookingByIdOrCode(idOrCode: string): Promise<BookingDetailRecord | null>;

  lookupBookingByCodeAndEmail(
    bookingCode: string,
    email: string,
  ): Promise<BookingDetailRecord | null>;

  listBookingsByUserId(
    userId: string,
    options?: { limit?: number },
  ): Promise<UserBookingsListResult>;

  findHistoricalShowtimeSnapshot?(
    showtimeId: string,
  ): Promise<BookingShowtimeSnapshot | null>;

  setPaymentTransactionRef(bookingId: string, txId: string): Promise<void>;

  countFailedPaymentEvents(bookingId: string): Promise<number>;

  hasPaymentTransactionForBooking(
    bookingId: string,
    txId: string,
  ): Promise<boolean>;

  handlePaymentCallbackAtomic(
    payload: PaymentCallbackPayload,
  ): Promise<PaymentCallbackAck['data']>;

  updateBookingRefundProjection(input: {
    bookingId: string;
    refundId: string | null;
    refundStatus: 'pending' | 'failed' | 'refunded';
  }): Promise<void>;
  findRefundJob?(
    bookingId: string,
    paymentTransactionId: string,
  ): Promise<{
    reason: import('@skycinema/contracts').RefundReason;
    amountVnd: number;
  } | null>;
}

const BOOKING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generateTicketCode(): string {
  const bytes = randomBytes(12);
  let suffix = '';
  for (let i = 0; i < 12; i += 1) {
    suffix += BOOKING_CODE_ALPHABET[bytes[i]! % BOOKING_CODE_ALPHABET.length];
  }
  return `TKT-${suffix}`;
}

export function generateBookingCode(now: Date): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const bytes = randomBytes(8);
  let suffix = '';
  for (let i = 0; i < 8; i += 1) {
    suffix += BOOKING_CODE_ALPHABET[bytes[i]! % BOOKING_CODE_ALPHABET.length];
  }
  return `SKC-${y}${m}${d}-${suffix}`;
}

export function isPgUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return code === '23505';
}

export function parseShowtimeSnapshot(
  raw: unknown,
): BookingShowtimeSnapshot | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const record = obj as Record<string, unknown>;
  const fields: Array<keyof BookingShowtimeSnapshot> = [
    'showtimeId',
    'movieId',
    'movieTitle',
    'ageRating',
    'formatLabel',
    'cinemaId',
    'cinemaName',
    'roomName',
    'startsAtIso',
  ];
  for (const field of fields) {
    if (typeof record[field] !== 'string' || record[field].length === 0) {
      return null;
    }
  }
  return {
    showtimeId: String(record.showtimeId),
    movieId: String(record.movieId),
    movieTitle: String(record.movieTitle),
    ageRating: String(record.ageRating),
    formatLabel: String(record.formatLabel),
    cinemaId: String(record.cinemaId),
    cinemaName: String(record.cinemaName),
    roomName: String(record.roomName),
    startsAtIso: String(record.startsAtIso),
  };
}
