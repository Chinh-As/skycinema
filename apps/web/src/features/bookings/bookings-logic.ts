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
  seats: BookingSeatLine[];
  combos: ComboItem[];
  seatsSubtotalVnd: number;
  combosSubtotalVnd: number;
  totalVnd: number;
  status: BookingStatus;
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
    const word = parts[0];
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
