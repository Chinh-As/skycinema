import {
  createSeatHoldResponseSchema,
  errorSchema,
  releaseSeatHoldResponseSchema,
  seatConflictDetailsSchema,
  seatHoldDetailResponseSchema,
  showtimeSeatsResponseSchema,
  type SeatHoldDetailResponse,
} from '@skycinema/contracts';
import type { SeatHoldSession, ShowtimeSeatMapData } from './seat-map-logic';

function buildAuthHeaders(
  accessToken?: string | null,
  extra?: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...extra,
  };
  if (accessToken && accessToken.trim().length > 0) {
    headers.Authorization = `Bearer ${accessToken.trim()}`;
  }
  return headers;
}

const API_BASE = (import.meta.env.VITE_API_URL || '/api/v1').replace(
  /\/+$/,
  '',
);

export class ShowtimeNotFoundError extends Error {
  readonly code = 'SHOWTIME_NOT_FOUND';

  constructor(showtimeId: string, message?: string) {
    super(message ?? `Không tìm thấy suất chiếu "${showtimeId}".`);
    this.name = 'ShowtimeNotFoundError';
  }
}

export class OnlineSalesClosedError extends Error {
  readonly code = 'ONLINE_SALES_CLOSED';

  constructor(message?: string) {
    super(
      message ??
        'Suất chiếu này đã ngừng bán vé trực tuyến (trong vòng 15 phút trước giờ chiếu).',
    );
    this.name = 'OnlineSalesClosedError';
  }
}

export class SeatConflictError extends Error {
  readonly code = 'SEAT_CONFLICT';
  readonly conflictSeatCodes: string[];
  readonly conflictSeatIds: string[];

  constructor(
    conflictSeatCodes: string[],
    conflictSeatIds: string[] = [],
    message?: string,
  ) {
    super(
      message ??
        `Ghế ${conflictSeatCodes.join(', ')} vừa được khách khác giữ hoặc đã bán — sơ đồ đã đồng bộ lại từ hệ thống.`,
    );
    this.name = 'SeatConflictError';
    this.conflictSeatCodes = conflictSeatCodes;
    this.conflictSeatIds = conflictSeatIds;
  }
}

export class BookingApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'BookingApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseApiError(
  response: Response,
  showtimeId?: string,
): Promise<Error> {
  let raw: unknown = null;
  try {
    raw = await response.json();
  } catch {
    return new BookingApiError(
      response.status,
      'API_ERROR',
      `Không thể kết nối dịch vụ đặt chỗ (${response.status}). Vui lòng thử lại.`,
    );
  }

  const parsed = errorSchema.safeParse(raw);
  if (!parsed.success) {
    return new BookingApiError(
      response.status,
      'API_ERROR',
      `Dịch vụ đặt chỗ trả về lỗi (${response.status}). Vui lòng thử lại.`,
    );
  }

  const { code, message, details } = parsed.data.error;
  if (code === 'SHOWTIME_NOT_FOUND') {
    return new ShowtimeNotFoundError(showtimeId ?? '', message);
  }
  if (code === 'ONLINE_SALES_CLOSED') {
    return new OnlineSalesClosedError(message);
  }
  if (code === 'SEAT_CONFLICT') {
    const conflictDetails = seatConflictDetailsSchema.safeParse(details);
    return new SeatConflictError(
      conflictDetails.success ? conflictDetails.data.conflictSeatCodes : [],
      conflictDetails.success ? conflictDetails.data.conflictSeatIds : [],
      message,
    );
  }

  return new BookingApiError(response.status, code, message);
}

export async function fetchShowtimeSeatMap(
  showtimeId: string,
  options?: { signal?: AbortSignal; accessToken?: string | null },
): Promise<ShowtimeSeatMapData> {
  const response = await fetch(
    `${API_BASE}/showtimes/${encodeURIComponent(showtimeId)}/seats`,
    {
      method: 'GET',
      credentials: 'include',
      headers: buildAuthHeaders(options?.accessToken),
      signal: options?.signal,
    },
  );

  if (!response.ok) {
    throw await parseApiError(response, showtimeId);
  }

  const json: unknown = await response.json();
  const parsed = showtimeSeatsResponseSchema.parse(json);
  const d = parsed.data;

  return {
    showtimeId: d.showtimeId,
    movieId: d.movieId,
    movieTitle: d.movieTitle,
    ageRating: d.ageRating,
    formatLabel: d.formatLabel,
    durationMinutes: d.durationMinutes,
    cinemaId: d.cinemaId,
    cinemaName: d.cinemaName,
    roomName: d.roomName,
    startsAtIso: d.startsAtIso,
    onlineBookingClosed: d.onlineBookingClosed,
    serverNowIso: d.serverNowIso,
    layoutSource: d.layoutSource,
    rows: [...d.rows],
    seats: d.seats.map((seat) => ({ ...seat })),
    activeHold: d.activeHold
      ? {
          holdId: d.activeHold.holdId,
          showtimeId: d.activeHold.showtimeId,
          seatIds: [...d.activeHold.seatIds],
          expiresAtIso: d.activeHold.expiresAtIso,
          subtotalVnd: d.activeHold.subtotalVnd,
        }
      : null,
  };
}

export async function createSeatHold(
  showtimeId: string,
  seatIds: readonly string[],
  options?: { accessToken?: string | null },
): Promise<SeatHoldSession> {
  if (seatIds.length === 0) {
    throw new Error('Vui lòng chọn ít nhất 1 ghế trước khi giữ chỗ.');
  }

  const response = await fetch(
    `${API_BASE}/showtimes/${encodeURIComponent(showtimeId)}/holds`,
    {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(options?.accessToken, {
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({ seatIds: [...seatIds] }),
    },
  );

  if (!response.ok) {
    throw await parseApiError(response, showtimeId);
  }

  const json: unknown = await response.json();
  const parsed = createSeatHoldResponseSchema.parse(json);
  const d = parsed.data;

  return {
    holdId: d.holdId,
    showtimeId: d.showtimeId,
    seatIds: [...d.seatIds],
    expiresAtIso: d.expiresAtIso,
    serverNowIso: d.serverNowIso,
    subtotalVnd: d.subtotalVnd,
  };
}

export async function fetchSeatHoldById(
  holdId: string,
  options?: { signal?: AbortSignal; accessToken?: string | null },
): Promise<SeatHoldDetailResponse['data']> {
  const response = await fetch(
    `${API_BASE}/holds/${encodeURIComponent(holdId)}`,
    {
      method: 'GET',
      credentials: 'include',
      headers: buildAuthHeaders(options?.accessToken),
      signal: options?.signal,
    },
  );

  if (!response.ok) {
    throw await parseApiError(response);
  }

  const json: unknown = await response.json();
  return seatHoldDetailResponseSchema.parse(json).data;
}

export async function releaseSeatHold(
  holdId: string,
  options?: { accessToken?: string | null },
): Promise<{
  released: boolean;
  holdId: string;
  status: 'released' | 'expired';
}> {
  const response = await fetch(
    `${API_BASE}/holds/${encodeURIComponent(holdId)}`,
    {
      method: 'DELETE',
      credentials: 'include',
      headers: buildAuthHeaders(options?.accessToken),
    },
  );

  if (!response.ok) {
    throw await parseApiError(response);
  }

  const json: unknown = await response.json();
  const parsed = releaseSeatHoldResponseSchema.parse(json);
  return parsed.data;
}
