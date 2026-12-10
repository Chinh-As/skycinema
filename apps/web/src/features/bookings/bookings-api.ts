import { createInitialDemoBookings } from '../../mocks/bookings';
import {
  calculateCheckoutTotalVnd,
  calculateCombosSubtotalVnd,
  canCancelBooking,
  maskEmail,
  maskFullName,
  validateTicketForCheckIn,
  type BookingRecord,
  type BookingStatus,
  type ComboItem,
  type TicketValidationResult,
} from './bookings-logic';

export class BookingNotFoundError extends Error {
  readonly code = 'BOOKING_NOT_FOUND';

  constructor(id: string) {
    super(`Không tìm thấy đơn đặt chỗ "${id}".`);
    this.name = 'BookingNotFoundError';
  }
}

const previewStore: BookingRecord[] = createInitialDemoBookings();

function cloneBooking(record: BookingRecord): BookingRecord {
  return {
    ...record,
    seats: record.seats.map((seat) => ({ ...seat })),
    combos: record.combos.map((combo) => ({ ...combo })),
    statusHistory: record.statusHistory.map((item) => ({ ...item })),
  };
}

function findIndexByIdOrCode(idOrCode: string): number {
  const normalized = idOrCode.trim().toLowerCase();
  return previewStore.findIndex(
    (item) =>
      item.bookingId.toLowerCase() === normalized ||
      item.bookingCode.toLowerCase() === normalized,
  );
}

export async function fetchBookingsList(filter?: {
  tab?: 'upcoming' | 'history';
  status?: BookingStatus | 'all';
  cinemaId?: string;
  query?: string;
}): Promise<BookingRecord[]> {
  let list = previewStore.map(cloneBooking);

  if (filter?.tab === 'upcoming') {
    list = list.filter(
      (b) =>
        b.status === 'confirmed' ||
        b.status === 'pending_payment' ||
        b.status === 'holding',
    );
  } else if (filter?.tab === 'history') {
    list = list.filter(
      (b) => b.status === 'cancelled' || b.status === 'expired',
    );
  }

  if (filter?.status && filter.status !== 'all') {
    list = list.filter((b) => b.status === filter.status);
  }

  if (filter?.cinemaId && filter.cinemaId !== 'all') {
    list = list.filter((b) => b.cinemaId === filter.cinemaId);
  }

  if (filter?.query) {
    const q = filter.query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (b) =>
          b.bookingCode.toLowerCase().includes(q) ||
          b.movieTitle.toLowerCase().includes(q) ||
          b.customerNameMasked.toLowerCase().includes(q) ||
          b.customerEmailMasked.toLowerCase().includes(q),
      );
    }
  }

  return list;
}

export async function fetchBookingById(
  bookingId: string,
): Promise<BookingRecord> {
  const idx = findIndexByIdOrCode(bookingId);
  if (idx === -1) {
    throw new BookingNotFoundError(bookingId);
  }
  return cloneBooking(previewStore[idx]);
}

export async function lookupGuestBooking(
  bookingCode: string,
  email: string,
): Promise<BookingRecord> {
  const normalizedCode = bookingCode.trim().toUpperCase();
  const normalizedEmail = email.trim().toLowerCase();

  const match = previewStore.find(
    (item) =>
      item.bookingCode.toUpperCase() === normalizedCode &&
      item.customerEmailNormalized.toLowerCase() === normalizedEmail,
  );

  if (!match) {
    throw new Error(
      'Không tìm thấy đặt chỗ khớp mã và email đã nhập. Vui lòng kiểm tra lại.',
    );
  }

  return cloneBooking(match);
}

export async function submitCheckoutPreview(
  bookingId: string,
  payload: {
    fullName: string;
    email: string;
    phone: string;
    combos: ComboItem[];
  },
): Promise<BookingRecord> {
  const idx = findIndexByIdOrCode(bookingId);
  if (idx === -1) {
    throw new BookingNotFoundError(bookingId);
  }

  const current = previewStore[idx];
  const selectedCombos = payload.combos
    .filter((c) => c.quantity > 0)
    .map((c) => ({ ...c }));
  const combosSubtotalVnd = calculateCombosSubtotalVnd(selectedCombos);
  const totalVnd = calculateCheckoutTotalVnd(
    current.seatsSubtotalVnd,
    selectedCombos,
  );

  const updated: BookingRecord = {
    ...current,
    customerNameMasked: maskFullName(payload.fullName),
    customerEmailMasked: maskEmail(payload.email),
    customerEmailNormalized: payload.email.trim().toLowerCase(),
    combos: selectedCombos,
    combosSubtotalVnd,
    totalVnd,
    status: current.status === 'holding' ? 'pending_payment' : current.status,
    statusHistory: [
      ...current.statusHistory,
      {
        label: 'Cập nhật combo & thông tin nhận vé (giao diện mẫu)',
        atIso: new Date().toISOString(),
      },
    ],
  };

  previewStore[idx] = updated;
  return cloneBooking(updated);
}

export async function cancelBookingPreview(
  bookingId: string,
): Promise<{ booking: BookingRecord; refundedVnd: number }> {
  const idx = findIndexByIdOrCode(bookingId);
  if (idx === -1) {
    throw new BookingNotFoundError(bookingId);
  }

  const current = previewStore[idx];
  const check = canCancelBooking(current, Date.now());
  if (!check.allowed) {
    throw new Error(check.reason ?? 'Không thể hủy đặt chỗ này.');
  }

  const refundedVnd = check.isPaidRefund ? current.totalVnd : 0;
  const updated: BookingRecord = {
    ...current,
    status: 'cancelled',
    ticketCode: null,
    holdExpiresAtIso: null,
    statusHistory: [
      ...current.statusHistory,
      {
        label: check.isPaidRefund
          ? 'Đã hủy & hoàn tiền giả lập toàn bộ (giao diện mẫu)'
          : 'Đã hủy đơn chưa thanh toán & giải phóng ghế',
        atIso: new Date().toISOString(),
      },
    ],
  };

  previewStore[idx] = updated;
  return { booking: cloneBooking(updated), refundedVnd };
}

export async function checkTicketPreview(
  ticketCode: string,
  showtimeId: string,
  cinemaId: string,
): Promise<TicketValidationResult> {
  const result = validateTicketForCheckIn(
    previewStore,
    ticketCode,
    showtimeId,
    cinemaId,
  );
  if (result.ok) {
    return { ok: true, booking: cloneBooking(result.booking) };
  }
  return {
    ...result,
    booking: result.booking ? cloneBooking(result.booking) : undefined,
  };
}

export async function confirmCheckInPreview(
  ticketCode: string,
  showtimeId: string,
  cinemaId: string,
): Promise<TicketValidationResult> {
  const result = validateTicketForCheckIn(
    previewStore,
    ticketCode,
    showtimeId,
    cinemaId,
  );
  if (!result.ok) {
    return {
      ...result,
      booking: result.booking ? cloneBooking(result.booking) : undefined,
    };
  }

  const idx = findIndexByIdOrCode(result.booking.bookingId);
  if (idx === -1) {
    return {
      ok: false,
      reason: 'NOT_FOUND',
      message: 'Không tìm thấy đơn đặt chỗ tương ứng.',
    };
  }

  const nowIso = new Date().toISOString();
  const updated: BookingRecord = {
    ...previewStore[idx],
    checkInStatus: 'checked_in',
    checkedInAtIso: nowIso,
    checkedInBy: 'Nhân viên soát vé (phiên xem trước)',
    statusHistory: [
      ...previewStore[idx].statusHistory,
      { label: 'Đã xác nhận check-in (1 lần)', atIso: nowIso },
    ],
  };

  previewStore[idx] = updated;
  return { ok: true, booking: cloneBooking(updated) };
}

export async function fetchShowtimeAudience(
  showtimeId: string,
): Promise<BookingRecord[]> {
  return previewStore
    .filter((b) => b.showtimeId === showtimeId && b.status === 'confirmed')
    .map(cloneBooking);
}
