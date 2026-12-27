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
  seatCount: 1 | 2;
  pairId?: string;
}

export interface SeatHoldSession {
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

export interface TicketTypeOption {
  id: SeatType;
  label: string;
  occupancyLabel: string;
  seatType: SeatType;
  unitSize: 1 | 2;
  priceVnd: number;
}

export type TicketQuantities = Record<SeatType, number>;

export const EMPTY_TICKET_QUANTITIES: TicketQuantities = {
  standard: 0,
  vip: 0,
  couple: 0,
};

const TICKET_TYPE_META: Record<
  SeatType,
  { label: string; occupancyLabel: string; unitSize: 1 | 2 }
> = {
  standard: { label: 'Ghế thường', occupancyLabel: 'ĐƠN', unitSize: 1 },
  vip: { label: 'Ghế VIP', occupancyLabel: 'ĐƠN', unitSize: 1 },
  couple: { label: 'Ghế đôi', occupancyLabel: 'ĐÔI · 2 CHỖ', unitSize: 2 },
};

const TICKET_TYPE_ORDER: readonly SeatType[] = ['standard', 'vip', 'couple'];

export function buildTicketTypeOptions(
  seats: readonly SeatItem[],
): TicketTypeOption[] {
  const options: TicketTypeOption[] = [];
  for (const type of TICKET_TYPE_ORDER) {
    const sample = seats.find((seat) => seat.type === type);
    if (!sample) continue;
    const meta = TICKET_TYPE_META[type];
    options.push({
      id: type,
      label: meta.label,
      occupancyLabel: meta.occupancyLabel,
      seatType: type,
      unitSize: meta.unitSize,
      priceVnd: sample.priceVnd,
    });
  }
  return options;
}

export function countRequestedTicketUnits(
  quantities: TicketQuantities,
): number {
  return quantities.standard + quantities.vip + quantities.couple * 2;
}

export function countSelectedSeatsByType(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
): TicketQuantities {
  const counts: TicketQuantities = { standard: 0, vip: 0, couple: 0 };
  const selectedSet = new Set(selectedIds);
  const seenGroups = new Set<string>();
  for (const seat of seats) {
    if (!selectedSet.has(seat.id)) continue;
    const groupKey = seat.pairId ?? seat.id;
    if (seenGroups.has(groupKey)) continue;
    seenGroups.add(groupKey);
    counts[seat.type] += 1;
  }
  return counts;
}

export function quantitiesFromSelectedSeats(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
): TicketQuantities {
  return countSelectedSeatsByType(seats, selectedIds);
}

export function doesSelectionMatchQuantities(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
  quantities: TicketQuantities,
): boolean {
  if (countRequestedTicketUnits(quantities) <= 0) return false;
  const selected = countSelectedSeatsByType(seats, selectedIds);
  return TICKET_TYPE_ORDER.every((type) => selected[type] === quantities[type]);
}

export function trimSelectedSeatsToQuantities(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
  quantities: TicketQuantities,
): string[] {
  const seatById = new Map(seats.map((seat) => [seat.id, seat]));
  const keptCounts: TicketQuantities = { standard: 0, vip: 0, couple: 0 };
  const groupDecision = new Map<string, boolean>();
  const keptIds: string[] = [];

  for (const id of selectedIds) {
    const seat = seatById.get(id);
    if (!seat) continue;
    const groupKey = seat.pairId ?? seat.id;
    let shouldKeep = groupDecision.get(groupKey);
    if (shouldKeep === undefined) {
      shouldKeep = keptCounts[seat.type] < quantities[seat.type];
      groupDecision.set(groupKey, shouldKeep);
      if (shouldKeep) {
        keptCounts[seat.type] += 1;
      }
    }
    if (shouldKeep) {
      keptIds.push(id);
    }
  }

  return keptIds;
}

export function toggleSeatSelection(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
  seatId: string,
  targetQuantities?: TicketQuantities,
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

  if (targetQuantities) {
    const requested = targetQuantities[target.type];
    const currentByType = countSelectedSeatsByType(seats, selectedIds);
    if (requested <= 0) {
      return {
        nextSelectedIds: [...selectedIds],
        error: `Bạn chưa chọn số lượng vé ${seatTypeLabel(target.type)}.`,
      };
    }
    if (currentByType[target.type] >= requested) {
      return {
        nextSelectedIds: [...selectedIds],
        error: `Bạn đã chọn đủ ${requested} vé ${seatTypeLabel(target.type)}.`,
      };
    }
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
