import {
  createSeatHoldResponseSchema,
  releaseSeatHoldResponseSchema,
  scheduleListSchema,
  seatConflictDetailsSchema,
  seatHoldDetailResponseSchema,
  showtimeSeatsResponseSchema,
  type SeatHoldDetailResponse,
} from '@skycinema/contracts';
import { ApiError, apiClient } from '../../lib/api';
import type { SeatHoldSession, ShowtimeSeatMapData } from './seat-map-logic';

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

export class SeatUnavailableError extends Error {
  readonly code = 'SEAT_UNAVAILABLE';

  constructor(message?: string) {
    super(
      message ??
        'Một hoặc nhiều ghế đã chọn hiện không khả dụng (đang bảo trì hoặc tạm khóa).',
    );
    this.name = 'SeatUnavailableError';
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

function mapSeatMapError(error: unknown, showtimeId?: string): never {
  if (!(error instanceof ApiError)) {
    throw error;
  }
  const { status, code, message, details } = error;
  if (code === 'SHOWTIME_NOT_FOUND') {
    throw new ShowtimeNotFoundError(showtimeId ?? '', message);
  }
  if (code === 'ONLINE_SALES_CLOSED') {
    throw new OnlineSalesClosedError(message);
  }
  if (code === 'SEAT_UNAVAILABLE') {
    throw new SeatUnavailableError(message);
  }
  if (code === 'SEAT_CONFLICT') {
    const conflictDetails = seatConflictDetailsSchema.safeParse(details);
    throw new SeatConflictError(
      conflictDetails.success ? conflictDetails.data.conflictSeatCodes : [],
      conflictDetails.success ? conflictDetails.data.conflictSeatIds : [],
      message,
    );
  }
  throw new BookingApiError(status, code, message);
}

export interface PublicShowtimeSwitchItem {
  id: string;
  movieTitle: string;
  cinemaName: string;
  roomName: string;
  startsAtIso: string;
  format: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchOnSaleShowtimes(options?: {
  movieId?: string;
  cinemaId?: string;
  date?: string;
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
}): Promise<PublicShowtimeSwitchItem[]> {
  const params = new URLSearchParams({
    page: String(options?.page ?? 1),
    pageSize: String(options?.pageSize ?? 20),
  });
  if (options?.movieId && UUID_RE.test(options.movieId)) {
    params.set('movieId', options.movieId);
  }
  if (options?.cinemaId && UUID_RE.test(options.cinemaId)) {
    params.set('cinemaId', options.cinemaId);
  }
  if (options?.date) {
    params.set('date', options.date);
  }

  try {
    const parsed = await apiClient.get(`/showtimes?${params.toString()}`, {
      schema: scheduleListSchema,
      signal: options?.signal,
    });

    return parsed.data.map((row) => ({
      id: row.id,
      movieTitle: row.movieTitle,
      cinemaName: row.cinemaName,
      roomName: row.roomName,
      startsAtIso: row.startsAtIso,
      format: row.format,
    }));
  } catch (error) {
    mapSeatMapError(error);
  }
}

export async function fetchShowtimeSeatMap(
  showtimeId: string,
  options?: { signal?: AbortSignal; accessToken?: string | null },
): Promise<ShowtimeSeatMapData> {
  try {
    const parsed = await apiClient.get(
      `/showtimes/${encodeURIComponent(showtimeId)}/seats`,
      {
        schema: showtimeSeatsResponseSchema,
        accessToken: options?.accessToken ?? undefined,
        signal: options?.signal,
      },
    );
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
            studentSeatIds: d.activeHold.studentSeatIds,
            expiresAtIso: d.activeHold.expiresAtIso,
            subtotalVnd: d.activeHold.subtotalVnd,
          }
        : null,
    };
  } catch (error) {
    mapSeatMapError(error, showtimeId);
  }
}

export async function createSeatHold(
  showtimeId: string,
  seatIds: readonly string[],
  options?: {
    accessToken?: string | null;
    expectedTicketCount?: number;
    studentSeatIds?: string[];
  },
): Promise<SeatHoldSession> {
  if (seatIds.length === 0) {
    throw new Error('Vui lòng chọn ít nhất 1 ghế trước khi giữ chỗ.');
  }

  try {
    const parsed = await apiClient.post(
      `/showtimes/${encodeURIComponent(showtimeId)}/holds`,
      {
        seatIds: [...seatIds],
        ...(options?.studentSeatIds?.length
          ? { studentSeatIds: options.studentSeatIds }
          : {}),
        ...(options?.expectedTicketCount !== undefined
          ? { expectedTicketCount: options.expectedTicketCount }
          : {}),
      },
      {
        schema: createSeatHoldResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    const d = parsed.data;

    return {
      holdId: d.holdId,
      showtimeId: d.showtimeId,
      seatIds: [...d.seatIds],
      studentSeatIds: d.studentSeatIds,
      expiresAtIso: d.expiresAtIso,
      serverNowIso: d.serverNowIso,
      subtotalVnd: d.subtotalVnd,
    };
  } catch (error) {
    mapSeatMapError(error, showtimeId);
  }
}

export async function fetchSeatHoldById(
  holdId: string,
  options?: { signal?: AbortSignal; accessToken?: string | null },
): Promise<SeatHoldDetailResponse['data']> {
  try {
    const parsed = await apiClient.get(`/holds/${encodeURIComponent(holdId)}`, {
      schema: seatHoldDetailResponseSchema,
      accessToken: options?.accessToken ?? undefined,
      signal: options?.signal,
    });
    return parsed.data;
  } catch (error) {
    mapSeatMapError(error);
  }
}

export async function releaseSeatHold(
  holdId: string,
  options?: { accessToken?: string | null },
): Promise<{
  released: boolean;
  holdId: string;
  status: 'released' | 'expired';
}> {
  try {
    const parsed = await apiClient.delete(
      `/holds/${encodeURIComponent(holdId)}`,
      {
        schema: releaseSeatHoldResponseSchema,
        accessToken: options?.accessToken ?? undefined,
      },
    );
    return parsed.data;
  } catch (error) {
    mapSeatMapError(error);
  }
}
