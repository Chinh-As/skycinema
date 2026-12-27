export const MAX_SEAT_UNITS = 8;
export const HOLD_DURATION_SECONDS = 5 * 60;
export const ONLINE_SALES_CUTOFF_MINUTES = 15;
export const URGENT_HOLD_THRESHOLD_SECONDS = 60;

export type SeatType = 'standard' | 'vip' | 'couple';
export type SeatStatus =
  'available' | 'held_by_me' | 'held_by_other' | 'sold' | 'unavailable';

export interface SeatItem {
  id: string;
  code: string;
  row: string;
  col: number;
  type: SeatType;
  status: SeatStatus;
  priceVnd: number;
  studentPriceVnd?: number;
  seatCount: 1 | 2;
  pairId?: string;
}

export interface SeatHoldSession {
  studentSeatIds?: string[];
  holdId: string;
  showtimeId: string;
  seatIds: string[];
  expiresAtIso: string;
  serverNowIso?: string;
  subtotalVnd: number;
  demoMode?: boolean;
}

export interface ShowtimeSeatMapData {
  showtimeId: string;
  movieId: string;
  movieTitle: string;
  ageRating: string;
  formatLabel: string;
  durationMinutes: number;
  cinemaId: string;
  cinemaName: string;
  roomName: string;
  startsAtIso: string;
  onlineBookingClosed?: boolean;
  serverNowIso?: string;
  layoutSource?: 'cinemas_api' | 'seeded_fallback';
  rows: string[];
  seats: SeatItem[];
  activeHold?: SeatHoldSession | null;
  demoMode?: boolean;
}

export function getSeatGroupIds(
  seats: readonly SeatItem[],
  seatId: string,
): string[] {
  const target = seats.find((seat) => seat.id === seatId);
  if (!target) return [];
  if (!target.pairId) return [target.id];
  return seats
    .filter((seat) => seat.pairId === target.pairId)
    .map((seat) => seat.id);
}

export function countSelectedSeatUnits(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
): number {
  const selectedSet = new Set(selectedIds);
  return seats.reduce(
    (sum, seat) => (selectedSet.has(seat.id) ? sum + seat.seatCount : sum),
    0,
  );
}

export function toggleSeatSelection(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
  seatId: string,
): { nextSelectedIds: string[]; error?: string } {
  const target = seats.find((seat) => seat.id === seatId);
  if (!target) {
    return {
      nextSelectedIds: [...selectedIds],
      error: 'Không tìm thấy ghế đã chọn.',
    };
  }

  const groupIds = getSeatGroupIds(seats, seatId);
  const groupSet = new Set(groupIds);
  const isAlreadySelected = groupIds.every((id) => selectedIds.includes(id));

  if (isAlreadySelected) {
    return {
      nextSelectedIds: selectedIds.filter((id) => !groupSet.has(id)),
    };
  }

  const groupSeats = seats.filter((seat) => groupSet.has(seat.id));
  if (groupSeats.some((seat) => seat.status === 'sold')) {
    return {
      nextSelectedIds: [...selectedIds],
      error: 'Ghế này đã được bán, vui lòng chọn ghế khác.',
    };
  }

  if (groupSeats.some((seat) => seat.status === 'unavailable')) {
    return {
      nextSelectedIds: [...selectedIds],
      error: 'Ghế này hiện không khả dụng (đang bảo trì hoặc tạm khóa).',
    };
  }

  if (groupSeats.some((seat) => seat.status === 'held_by_other')) {
    return {
      nextSelectedIds: [...selectedIds],
      error: 'Ghế này đang được khách khác giữ.',
    };
  }

  const candidateIds = Array.from(new Set([...selectedIds, ...groupIds]));
  if (countSelectedSeatUnits(seats, candidateIds) > MAX_SEAT_UNITS) {
    return {
      nextSelectedIds: [...selectedIds],
      error: 'Tối đa 8 chỗ mỗi lượt đặt (ghế đôi tính 2 chỗ).',
    };
  }

  return { nextSelectedIds: candidateIds };
}

export function calculateSeatsSubtotalVnd(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
): number {
  const selectedSet = new Set(selectedIds);
  return seats.reduce(
    (sum, seat) => (selectedSet.has(seat.id) ? sum + seat.priceVnd : sum),
    0,
  );
}

export function computeServerClockOffsetMs(
  serverNowIso: string | undefined,
  clientNowMs: number,
): number {
  if (!serverNowIso) return 0;
  const serverNowMs = Date.parse(serverNowIso);
  if (Number.isNaN(serverNowMs)) return 0;
  return serverNowMs - clientNowMs;
}

export function computeRemainingHoldSeconds(
  expiresAtIso: string | null,
  nowMs: number,
): number {
  if (!expiresAtIso) return 0;
  const expiresMs = Date.parse(expiresAtIso);
  if (Number.isNaN(expiresMs)) return 0;
  return Math.max(0, Math.ceil((expiresMs - nowMs) / 1000));
}

export function isOnlineBookingClosed(
  startsAtIso: string,
  nowMs: number,
  cutoffMinutes = ONLINE_SALES_CUTOFF_MINUTES,
): boolean {
  const startsMs = Date.parse(startsAtIso);
  if (Number.isNaN(startsMs)) return false;
  return startsMs - nowMs <= cutoffMinutes * 60_000;
}

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))}\u00A0₫`;
}

export function formatShowtimeDateTime(iso: string): {
  date: string;
  time: string;
} {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { date: '--/--/----', time: '--:--' };
  }

  const date = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parsed);

  const time = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);

  return { date, time };
}

export function formatCountdown(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function seatTypeLabel(type: SeatType): string {
  switch (type) {
    case 'standard':
      return 'Thường';
    case 'vip':
      return 'VIP';
    case 'couple':
      return 'Ghế đôi (2 chỗ)';
  }
}

export function seatStatusLabel(
  status: SeatStatus,
  isSelected: boolean,
): string {
  if (isSelected) return 'Đang chọn';
  switch (status) {
    case 'available':
      return 'Trống';
    case 'held_by_me':
      return 'Đang chọn';
    case 'held_by_other':
      return 'Đang được giữ';
    case 'sold':
      return 'Đã bán';
    case 'unavailable':
      return 'Không khả dụng';
  }
}
