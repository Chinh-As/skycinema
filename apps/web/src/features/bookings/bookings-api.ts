import {
  bookingCombosResponseSchema,
  bookingCancellationApiResponseSchema,
  checkInResponseSchema,
  bookingDetailResponseSchema,
  lookupBookingResponseSchema,
  paymentRefundResponseSchema,
  paymentTransactionResponseSchema,
  confirmCheckInRequestSchema,
  staffBookingListResponseSchema,
  showtimeAudienceResponseSchema,
  staffShowtimesResponseSchema,
  ticketValidationResponseSchema,
  type AdminBookingRefundRequest,
  type BookingDetailData,
  type BookingCancellationResult,
  type AudienceTicketDto,
  type StaffShowtimeDto,
  type TicketValidationResponse,
  type CreateBookingRequest,
  type LookupBookingSummary,
  type PaymentRefundResponse,
  type PaymentTransactionResponse,
} from '@skycinema/contracts';
import { ApiError, apiClient } from '../../lib/api';
import {
  calculateCheckoutTotalVnd,
  calculateCombosSubtotalVnd,
  canCancelBooking,
  mapBookingDetailToRecord,
  maskEmail,
  maskFullName,
  validateTicketForCheckIn,
  type BookingRecord,
  type BookingStatus,
  type ComboItem,
  type TicketValidationResult,
} from './bookings-logic';

export class BookingsHttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'BookingsHttpError';
    this.status = status;
    this.code = code;
  }
}

function mapBookingsError(error: unknown): never {
  if (error instanceof ApiError) {
    if (error.code === 'BOOKING_NOT_FOUND') {
      throw new BookingNotFoundError(error.message);
    }
    if (error.status === 0 || error.code === 'NETWORK_ERROR') {
      throw new BookingsHttpError(
        error.status,
        'API_ERROR',
        'Không thể kết nối dịch vụ đặt chỗ. Vui lòng thử lại.',
      );
    }
    throw new BookingsHttpError(error.status, error.code, error.message);
  }
  throw error;
}

export async function fetchBookingCombos(
  cinemaId: string,
  options?: {
    signal?: AbortSignal;
  },
): Promise<ComboItem[]> {
  try {
    const parsed = await apiClient.get(
      `/bookings/combos?cinemaId=${encodeURIComponent(cinemaId)}`,
      {
        schema: bookingCombosResponseSchema,
        signal: options?.signal,
      },
    );
    return parsed.data.combos.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      priceVnd: c.priceVnd,
      quantity: 0,
    }));
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function createBooking(
  input: CreateBookingRequest,
  options?: { accessToken?: string | null },
): Promise<BookingDetailData> {
  try {
    const parsed = await apiClient.post('/bookings', input, {
      schema: bookingDetailResponseSchema,
      accessToken: options?.accessToken ?? undefined,
    });
    return parsed.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function createBookingPayment(
  bookingId: string,
  options?: { accessToken?: string | null },
): Promise<PaymentTransactionResponse['data']> {
  try {
    const parsed = await apiClient.post(
      `/bookings/${encodeURIComponent(bookingId)}/payments`,
      undefined,
      {
        schema: paymentTransactionResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return parsed.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function fetchBookingPaymentStatus(
  bookingId: string,
  paymentTransactionId: string,
  options?: { accessToken?: string | null; signal?: AbortSignal },
): Promise<PaymentTransactionResponse['data']> {
  try {
    const parsed = await apiClient.get(
      `/bookings/${encodeURIComponent(bookingId)}/payments/${encodeURIComponent(paymentTransactionId)}`,
      {
        schema: paymentTransactionResponseSchema,
        accessToken: options?.accessToken ?? undefined,
        signal: options?.signal,
      },
    );
    return parsed.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function refundBookingAdmin(
  bookingId: string,
  payload: AdminBookingRefundRequest,
  options?: { accessToken?: string | null },
): Promise<PaymentRefundResponse['data']> {
  try {
    const parsed = await apiClient.post(
      `/admin/bookings/${encodeURIComponent(bookingId)}/refund`,
      payload,
      {
        schema: paymentRefundResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return parsed.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function cancelBookingRequest(
  bookingId: string,
  options?: { accessToken?: string | null },
): Promise<BookingCancellationResult> {
  try {
    const response = await apiClient.post(
      `/bookings/${encodeURIComponent(bookingId)}/cancel`,
      undefined,
      {
        schema: bookingCancellationApiResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return response.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function cancelBookingAdminRequest(
  bookingId: string,
  options?: { accessToken?: string | null },
): Promise<BookingCancellationResult> {
  try {
    const response = await apiClient.post(
      `/admin/bookings/${encodeURIComponent(bookingId)}/cancel`,
      undefined,
      {
        schema: bookingCancellationApiResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return response.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function retryBookingRefund(
  bookingId: string,
  options?: { accessToken?: string | null },
): Promise<BookingCancellationResult> {
  try {
    const response = await apiClient.post(
      `/bookings/${encodeURIComponent(bookingId)}/refund-retry`,
      undefined,
      {
        schema: bookingCancellationApiResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return response.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function retryBookingRefundAdmin(
  bookingId: string,
  options?: { accessToken?: string | null },
): Promise<BookingCancellationResult> {
  try {
    const response = await apiClient.post(
      `/admin/bookings/${encodeURIComponent(bookingId)}/refund-retry`,
      undefined,
      {
        schema: bookingCancellationApiResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return response.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function fetchStaffBookings(
  filters: {
    query?: string;
    status?: BookingStatus | 'all';
    cinemaId?: string;
  },
  options?: { accessToken?: string | null; signal?: AbortSignal },
) {
  const params = new URLSearchParams();
  const query = filters.query?.trim();
  if (query) params.set('query', query);
  if (filters.status && filters.status !== 'all') {
    params.set('status', filters.status);
  }
  if (filters.cinemaId && filters.cinemaId !== 'all') {
    params.set('cinemaId', filters.cinemaId);
  }

  const queryString = params.toString();
  try {
    const parsed = await apiClient.get(
      `/staff/bookings${queryString ? `?${queryString}` : ''}`,
      {
        schema: staffBookingListResponseSchema,
        accessToken: options?.accessToken ?? undefined,
        signal: options?.signal,
      },
    );
    return parsed.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export class BookingNotFoundError extends Error {
  readonly code = 'BOOKING_NOT_FOUND';

  constructor(id: string) {
    super(`Không tìm thấy đơn đặt chỗ "${id}".`);
    this.name = 'BookingNotFoundError';
  }
}

export const PREVIEW_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_PREVIEW === 'true';

let previewStore: BookingRecord[] | null = null;

async function getPreviewStore(): Promise<BookingRecord[]> {
  if (!PREVIEW_ENABLED) return [];
  if (!previewStore) {
    const mocks = await import('../../mocks/bookings');
    previewStore = mocks.createInitialDemoBookings();
  }
  return previewStore;
}

export async function loadPreviewCombos() {
  if (!PREVIEW_ENABLED) return [] as const;
  const mocks = await import('../../mocks/bookings');
  return mocks.DEMO_COMBOS;
}

export async function loadPreviewCinemas() {
  if (!PREVIEW_ENABLED) return [] as const;
  const mocks = await import('../../mocks/bookings');
  return mocks.DEMO_CINEMAS;
}

export async function loadPreviewShowtimeOptions() {
  if (!PREVIEW_ENABLED) return [] as const;
  const mocks = await import('../../mocks/bookings');
  return mocks.DEMO_SHOWTIME_OPTIONS;
}

function cloneBooking(record: BookingRecord): BookingRecord {
  return {
    ...record,
    seats: record.seats.map((seat) => ({ ...seat })),
    combos: record.combos.map((combo) => ({ ...combo })),
    statusHistory: record.statusHistory.map((item) => ({ ...item })),
  };
}

async function findIndexByIdOrCode(idOrCode: string): Promise<number> {
  const store = await getPreviewStore();
  const normalized = idOrCode.trim().toLowerCase();
  return store.findIndex(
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
  let list = (await getPreviewStore()).map(cloneBooking);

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
  options?: { accessToken?: string | null; signal?: AbortSignal },
): Promise<BookingRecord> {
  try {
    const parsed = await apiClient.get(
      `/bookings/${encodeURIComponent(bookingId)}`,
      {
        schema: bookingDetailResponseSchema,
        accessToken: options?.accessToken ?? undefined,
        signal: options?.signal,
      },
    );
    return mapBookingDetailToRecord(parsed.data);
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function lookupGuestBooking(
  bookingCode: string,
  email: string,
): Promise<LookupBookingSummary> {
  try {
    const parsed = await apiClient.post(
      '/bookings/lookup',
      {
        bookingCode: bookingCode.trim(),
        email: email.trim(),
      },
      { schema: lookupBookingResponseSchema },
    );
    return parsed.data;
  } catch (error) {
    mapBookingsError(error);
  }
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
  const store = await getPreviewStore();
  const idx = await findIndexByIdOrCode(bookingId);
  if (idx === -1) {
    throw new BookingNotFoundError(bookingId);
  }

  const current = store[idx];
  if (!current) {
    throw new BookingNotFoundError(bookingId);
  }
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

  store[idx] = updated;
  return cloneBooking(updated);
}

export async function cancelBookingPreview(
  bookingId: string,
): Promise<{ booking: BookingRecord; refundedVnd: number }> {
  const store = await getPreviewStore();
  const idx = await findIndexByIdOrCode(bookingId);
  if (idx === -1) {
    throw new BookingNotFoundError(bookingId);
  }

  const current = store[idx];
  if (!current) {
    throw new BookingNotFoundError(bookingId);
  }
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

  store[idx] = updated;
  return { booking: cloneBooking(updated), refundedVnd };
}

export async function checkTicketPreview(
  ticketCode: string,
  showtimeId: string,
  cinemaId: string,
): Promise<TicketValidationResult> {
  const result = validateTicketForCheckIn(
    await getPreviewStore(),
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
    await getPreviewStore(),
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

  const store = await getPreviewStore();
  const idx = await findIndexByIdOrCode(result.booking.bookingId);
  if (idx === -1) {
    return {
      ok: false,
      reason: 'NOT_FOUND',
      message: 'Không tìm thấy đơn đặt chỗ tương ứng.',
    };
  }

  const current = store[idx];
  if (!current) {
    return {
      ok: false,
      reason: 'NOT_FOUND',
      message: 'Không tìm thấy đơn đặt chỗ tương ứng.',
    };
  }
  const nowIso = new Date().toISOString();
  const updated: BookingRecord = {
    ...current,
    checkInStatus: 'checked_in',
    checkedInAtIso: nowIso,
    checkedInBy: 'Nhân viên soát vé (phiên xem trước)',
    statusHistory: [
      ...current.statusHistory,
      { label: 'Đã xác nhận check-in (1 lần)', atIso: nowIso },
    ],
  };

  store[idx] = updated;
  return { ok: true, booking: cloneBooking(updated) };
}

export async function fetchShowtimeAudience(
  showtimeId: string,
  options?: { accessToken?: string | null },
): Promise<AudienceTicketDto[]> {
  try {
    const response = await apiClient.get(
      `/staff/showtimes/${encodeURIComponent(showtimeId)}/audience`,
      {
        schema: showtimeAudienceResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return response.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function fetchStaffShowtimes(options?: {
  accessToken?: string | null;
}): Promise<StaffShowtimeDto[]> {
  try {
    const response = await apiClient.get('/staff/showtimes', {
      schema: staffShowtimesResponseSchema,
      accessToken: options?.accessToken ?? undefined,
    });
    return response.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function validateStaffTicket(
  showtimeId: string,
  ticketCode: string,
  options?: { accessToken?: string | null },
): Promise<TicketValidationResponse['data']> {
  try {
    const response = await apiClient.post(
      `/staff/showtimes/${encodeURIComponent(showtimeId)}/tickets/validate`,
      { ticketCode },
      {
        schema: ticketValidationResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return response.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function confirmStaffCheckIn(
  showtimeId: string,
  ticketCode: string,
  options?: { accessToken?: string | null },
) {
  try {
    const response = await apiClient.post(
      `/staff/showtimes/${encodeURIComponent(showtimeId)}/check-ins`,
      confirmCheckInRequestSchema.parse({ ticketCode }),
      {
        schema: checkInResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return response.data;
  } catch (error) {
    mapBookingsError(error);
  }
}

export async function simulateBookingPayment(
  bookingId: string,
  transactionId: string,
  status: 'succeeded' | 'failed',
  accessToken: string | null,
) {
  try {
    await apiClient.post(
      `/bookings/${encodeURIComponent(bookingId)}/payments/${encodeURIComponent(transactionId)}/simulate`,
      { status },
      { accessToken: accessToken ?? undefined },
    );
  } catch (error) {
    mapBookingsError(error);
  }
}
