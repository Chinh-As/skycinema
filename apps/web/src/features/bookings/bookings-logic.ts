import { z } from 'zod';
import type { BookingDetailData } from '@skycinema/contracts';
import type { SeatType } from './seat-map-logic';

export const CANCELLATION_CUTOFF_MINUTES = 60;

export type BookingStatus =
  'holding' | 'pending_payment' | 'confirmed' | 'cancelled' | 'expired';

export type CheckInStatus = 'not_checked_in' | 'checked_in';

export interface ComboItem {
  id: string;
  name: string;
  description: string;
  priceVnd: number;
  quantity: number;
}

export interface BookingSeatLine {
  isStudent?: boolean;
  code: string;
  type: SeatType;
  priceVnd: number;
  seatCount: 1 | 2;
}

export interface BookingStatusHistoryEntry {
  label: string;
  atIso: string;
}

export interface BookingRecord {
  bookingId: string;
  bookingCode: string;
  ticketCode: string | null;
  tickets?: Array<{
    ticketCode: string;
    seatCode: string;
    qrPayload: string;
    status: 'valid' | 'used' | 'voided';
  }>;
  canSimulatePayment?: boolean;
  paymentTransactionRef?: string | null;
  showtimeId: string;
  movieTitle: string;
  ageRating: string;
  formatLabel: string;
  cinemaId: string;
  cinemaName: string;
  roomName: string;
  startsAtIso: string;
  customerNameMasked: string;
  customerEmailMasked: string;
  customerEmailNormalized: string;
  customerPhoneDisplay?: string;
  visibility?: 'full' | 'masked';
  qrPayload?: string | null;
  serverNowIso?: string | null;
  seats: BookingSeatLine[];
  combos: ComboItem[];
  seatsSubtotalVnd: number;
  combosSubtotalVnd: number;
  totalVnd: number;
  status: BookingStatus;
  refundStatus?: 'none' | 'required' | 'pending' | 'failed' | 'refunded';
  refundAmountVnd?: number;
  checkInStatus: CheckInStatus;
  checkedInAtIso: string | null;
  checkedInBy: string | null;
  holdExpiresAtIso: string | null;
  createdAtIso: string;
  statusHistory: BookingStatusHistoryEntry[];
  demoMode: boolean;
}

export type TicketRejectionReason =
  | 'NOT_FOUND'
  | 'NOT_CONFIRMED'
  | 'WRONG_CINEMA'
  | 'WRONG_SHOWTIME'
  | 'ALREADY_USED';

export type TicketValidationResult =
  | { ok: true; booking: BookingRecord }
  | {
      ok: false;
      reason: TicketRejectionReason;
      message: string;
      booking?: BookingRecord;
    };

export function calculateCombosSubtotalVnd(
  combos: readonly ComboItem[],
): number {
  return combos.reduce(
    (sum, combo) => sum + Math.max(0, combo.quantity) * combo.priceVnd,
    0,
  );
}

export function calculateCheckoutTotalVnd(
  seatsSubtotalVnd: number,
  combos: readonly ComboItem[],
): number {
  return seatsSubtotalVnd + calculateCombosSubtotalVnd(combos);
}

export function canCancelBooking(
  booking: Pick<BookingRecord, 'status' | 'checkInStatus' | 'startsAtIso'>,
  nowMs: number,
): { allowed: boolean; isPaidRefund: boolean; reason?: string } {
  if (booking.status === 'holding' || booking.status === 'pending_payment') {
    return { allowed: true, isPaidRefund: false };
  }

  if (booking.status === 'confirmed') {
    if (booking.checkInStatus === 'checked_in') {
      return {
        allowed: false,
        isPaidRefund: false,
        reason: 'Vé đã check-in không thể hủy.',
      };
    }

    const startsMs = Date.parse(booking.startsAtIso);
    if (
      !Number.isNaN(startsMs) &&
      startsMs - nowMs < CANCELLATION_CUTOFF_MINUTES * 60_000
    ) {
      return {
        allowed: false,
        isPaidRefund: false,
        reason:
          'Chỉ được hủy đơn đã thanh toán trước giờ chiếu ít nhất 60 phút.',
      };
    }

    return { allowed: true, isPaidRefund: true };
  }

  return {
    allowed: false,
    isPaidRefund: false,
    reason: 'Đơn này không còn ở trạng thái có thể hủy.',
  };
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (!domain) return '***';
  const visiblePrefix = local.slice(0, Math.min(2, local.length));
  return `${visiblePrefix}***@${domain}`;
}

export function maskFullName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '***';
  if (parts.length === 1) {
    const word = parts[0] ?? '';
    return `${word.slice(0, 1)}***`;
  }
  return `${parts[0]} *** ${parts[parts.length - 1]}`;
}

export function validateTicketForCheckIn(
  bookings: readonly BookingRecord[],
  rawTicketCode: string,
  activeShowtimeId: string,
  activeCinemaId: string,
): TicketValidationResult {
  const normalizedCode = rawTicketCode.trim().toUpperCase();
  if (!normalizedCode) {
    return {
      ok: false,
      reason: 'NOT_FOUND',
      message: 'Vui lòng nhập mã vé cần kiểm tra.',
    };
  }

  const booking = bookings.find(
    (item) => item.ticketCode?.toUpperCase() === normalizedCode,
  );

  if (!booking) {
    return {
      ok: false,
      reason: 'NOT_FOUND',
      message: `Không tìm thấy vé với mã "${normalizedCode}".`,
    };
  }

  if (booking.status !== 'confirmed') {
    return {
      ok: false,
      reason: 'NOT_CONFIRMED',
      message:
        'Vé không ở trạng thái đã xác nhận (đơn có thể đã hủy hoặc hết hạn).',
      booking,
    };
  }

  if (booking.cinemaId !== activeCinemaId) {
    return {
      ok: false,
      reason: 'WRONG_CINEMA',
      message: `Sai cụm rạp — Vé thuộc ${booking.cinemaName}, không thuộc cụm rạp đang soát vé.`,
      booking,
    };
  }

  if (booking.showtimeId !== activeShowtimeId) {
    return {
      ok: false,
      reason: 'WRONG_SHOWTIME',
      message: `Sai suất chiếu — Vé thuộc ${booking.roomName} (${booking.bookingCode}), không khớp suất đang soát vé.`,
      booking,
    };
  }

  if (booking.checkInStatus === 'checked_in') {
    return {
      ok: false,
      reason: 'ALREADY_USED',
      message: `Vé này đã được check-in${
        booking.checkedInBy ? ` bởi ${booking.checkedInBy}` : ''
      }. Mỗi vé chỉ được check-in một lần duy nhất.`,
      booking,
    };
  }

  return { ok: true, booking };
}

export function bookingStatusMeta(status: BookingStatus): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  switch (status) {
    case 'confirmed':
      return { label: 'Đã xác nhận', tone: 'success' };
    case 'holding':
      return { label: 'Đang giữ ghế', tone: 'warning' };
    case 'pending_payment':
      return { label: 'Chờ thanh toán', tone: 'warning' };
    case 'expired':
      return { label: 'Hết hạn giữ ghế', tone: 'danger' };
    case 'cancelled':
      return { label: 'Đã hủy', tone: 'neutral' };
  }
}

export interface LiveHoldSeatItem {
  isStudent?: boolean;
  id: string;
  code: string;
  seatType: 'STANDARD' | 'VIP' | 'COUPLE';
  priceVnd: number;
}

export interface LiveHoldCheckoutHandoff {
  holdId: string;
  showtimeId: string;
  cinemaId?: string;
  movieTitle: string;
  ageRating: 'P' | 'K' | 'T13' | 'T16' | 'T18';
  format: string;
  cinemaName: string;
  roomName: string;
  startsAtIso: string;
  seats: LiveHoldSeatItem[];
  ticketSubtotalVnd: number;
  expiresAtIso: string;
  serverTimeOffsetMs: number;
  source: 'live-hold' | 'sample-preview';
}

const HOLD_STORAGE_PREFIX = 'skycinema.hold.';

export function saveLiveHoldHandoff(handoff: LiveHoldCheckoutHandoff): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(
      `${HOLD_STORAGE_PREFIX}${handoff.holdId}`,
      JSON.stringify(handoff),
    );
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function readLiveHoldHandoff(
  holdId: string,
): LiveHoldCheckoutHandoff | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(
      `${HOLD_STORAGE_PREFIX}${holdId}`,
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LiveHoldCheckoutHandoff>;
    if (
      !parsed ||
      typeof parsed.holdId !== 'string' ||
      parsed.holdId !== holdId ||
      !Array.isArray(parsed.seats) ||
      typeof parsed.expiresAtIso !== 'string'
    ) {
      return null;
    }
    return parsed as LiveHoldCheckoutHandoff;
  } catch {
    return null;
  }
}

export function clearLiveHoldHandoff(holdId: string): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.removeItem(`${HOLD_STORAGE_PREFIX}${holdId}`);
  } catch {
    // Ignore storage access errors
  }
}

export function isLiveHoldExpired(
  handoff: Pick<LiveHoldCheckoutHandoff, 'expiresAtIso' | 'serverTimeOffsetMs'>,
  clientNowMs = Date.now(),
): boolean {
  const expiresMs = Date.parse(handoff.expiresAtIso);
  if (Number.isNaN(expiresMs)) return true;
  return clientNowMs + handoff.serverTimeOffsetMs >= expiresMs;
}

export interface AdminAudienceRow {
  ticketCode: string;
  bookingCode: string;
  seatCodes: string[];
  maskedHolderName: string;
  checkInStatus: 'CHECKED_IN' | 'NOT_CHECKED_IN';
  checkedInAtIso?: string;
}

export interface AdminAudienceSummary {
  showtimeId: string;
  movieTitle: string;
  cinemaName: string;
  roomName: string;
  startsAtIso: string;
  totalTickets: number;
  checkedInCount: number;
  pendingCount: number;
  checkInRatePercent: number;
  attendees: AdminAudienceRow[];
}

export function buildAdminAudienceSummary(
  showtimeId: string,
  bookings: readonly BookingRecord[],
): AdminAudienceSummary | null {
  const showtimeBookings = bookings.filter((b) => b.showtimeId === showtimeId);
  const reference = showtimeBookings[0];
  if (!reference) return null;

  const confirmed = showtimeBookings.filter((b) => b.status === 'confirmed');
  const attendees: AdminAudienceRow[] = confirmed.map((b) => ({
    ticketCode: b.ticketCode ?? b.bookingCode,
    bookingCode: b.bookingCode,
    seatCodes: b.seats.map((s) => s.code),
    maskedHolderName: b.customerNameMasked,
    checkInStatus:
      b.checkInStatus === 'checked_in' ? 'CHECKED_IN' : 'NOT_CHECKED_IN',
    checkedInAtIso: b.checkedInAtIso ?? undefined,
  }));

  const totalTickets = attendees.length;
  const checkedInCount = attendees.filter(
    (a) => a.checkInStatus === 'CHECKED_IN',
  ).length;
  const pendingCount = totalTickets - checkedInCount;
  const checkInRatePercent =
    totalTickets > 0 ? Math.round((checkedInCount / totalTickets) * 100) : 0;

  return {
    showtimeId,
    movieTitle: reference.movieTitle,
    cinemaName: reference.cinemaName,
    roomName: reference.roomName,
    startsAtIso: reference.startsAtIso,
    totalTickets,
    checkedInCount,
    pendingCount,
    checkInRatePercent,
    attendees,
  };
}

export function resolveCheckoutRecipientEmail(
  accountEmail: string | undefined,
  guestEmail: string,
): string {
  return (accountEmail || guestEmail).trim();
}

export const recipientSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Vui lòng nhập họ tên đầy đủ (tối thiểu 2 ký tự).'),
  email: z.string().trim().email('Địa chỉ email nhận vé không đúng định dạng.'),
  phone: z
    .string()
    .trim()
    .regex(
      /^(0|\+84)[0-9]{8,10}$/,
      'Số điện thoại không hợp lệ (VD: 0901234567).',
    ),
});

export type RecipientFormValues = z.infer<typeof recipientSchema>;

const STATUS_LABEL_MAP: Record<string, string> = {
  pending_payment: 'Chờ thanh toán',
  confirmed: 'Đã xác nhận thanh toán',
  cancelled: 'Đã hủy đặt chỗ',
  expired: 'Hết hạn giữ ghế',
};

export function mapBookingDetailToRecord(
  detail: BookingDetailData,
): BookingRecord {
  return {
    bookingId: detail.id,
    bookingCode: detail.bookingCode,
    ticketCode: detail.ticket?.ticketCode ?? null,
    tickets: detail.tickets?.map((ticket) => ({
      ticketCode: ticket.ticketCode,
      seatCode: ticket.seatCode,
      qrPayload: ticket.qrPayload,
      status: ticket.status,
    })),
    canSimulatePayment: detail.canSimulatePayment,
    paymentTransactionRef: detail.paymentTransactionRef,
    showtimeId: detail.showtime.showtimeId,
    movieTitle: detail.showtime.movieTitle,
    ageRating: detail.showtime.ageRating,
    formatLabel: detail.showtime.formatLabel,
    cinemaId: detail.showtime.cinemaId,
    cinemaName: detail.showtime.cinemaName,
    roomName: detail.showtime.roomName,
    startsAtIso: detail.showtime.startsAtIso,
    customerNameMasked:
      detail.visibility === 'full'
        ? (detail.customer.name ?? detail.customer.nameMasked)
        : detail.customer.nameMasked,
    customerEmailMasked:
      detail.visibility === 'full'
        ? (detail.customer.email ?? detail.customer.emailMasked)
        : detail.customer.emailMasked,
    customerEmailNormalized: (
      detail.customer.email ?? detail.customer.emailMasked
    )
      .trim()
      .toLowerCase(),
    customerPhoneDisplay:
      detail.visibility === 'full'
        ? (detail.customer.phone ?? detail.customer.phoneMasked)
        : detail.customer.phoneMasked,
    visibility: detail.visibility,
    qrPayload: detail.ticket?.qrPayload ?? null,
    serverNowIso: detail.serverNowIso,
    seats: detail.seats.map((s) => ({
      code: s.seatCode,
      type: s.seatType,
      isStudent: s.isStudent,
      priceVnd: s.unitPriceVnd,
      seatCount: s.seatCount,
    })),
    combos: detail.combos.map((c) => ({
      id: c.comboId,
      name: c.comboName,
      description: '',
      priceVnd: c.unitPriceVnd,
      quantity: c.quantity,
    })),
    seatsSubtotalVnd: detail.seatsSubtotalVnd,
    combosSubtotalVnd: detail.combosSubtotalVnd,
    totalVnd: detail.totalVnd,
    status: detail.status,
    refundStatus: detail.refundStatus,
    refundAmountVnd: detail.refundAmountVnd,
    checkInStatus:
      detail.ticket?.status === 'used' ? 'checked_in' : 'not_checked_in',
    checkedInAtIso: null,
    checkedInBy: null,
    holdExpiresAtIso: detail.holdExpiresAtIso,
    createdAtIso: detail.createdAtIso,
    statusHistory: detail.statusHistory.map((h) => ({
      label: h.reason || STATUS_LABEL_MAP[h.toStatus] || h.toStatus,
      atIso: h.createdAtIso,
    })),
    demoMode: false,
  };
}
