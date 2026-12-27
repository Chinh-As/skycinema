import { ticketLabels } from '@skycinema/contracts';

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

export type TicketCategory =
  'adult' | 'student' | 'adultCouple' | 'studentCouple';

export type SeatGroupKind = 'single' | 'couple';

export interface TicketTypeOption {
  id: TicketCategory;
  label: string;
  occupancyLabel: string;
  seatGroup: SeatGroupKind;
  isStudent: boolean;
  unitSize: 1 | 2;
  priceVnd: number;
}

export type TicketQuantities = Record<TicketCategory, number>;

export const EMPTY_TICKET_QUANTITIES: TicketQuantities = {
  adult: 0,
  student: 0,
  adultCouple: 0,
  studentCouple: 0,
};

const TICKET_CATEGORY_META: Record<
  TicketCategory,
  { occupancyLabel: string; seatGroup: SeatGroupKind; isStudent: boolean }
> = {
  adult: { occupancyLabel: 'ĐƠN', seatGroup: 'single', isStudent: false },
  student: { occupancyLabel: 'ĐƠN', seatGroup: 'single', isStudent: true },
  adultCouple: {
    occupancyLabel: 'ĐÔI · 2 CHỖ',
    seatGroup: 'couple',
    isStudent: false,
  },
  studentCouple: {
    occupancyLabel: 'ĐÔI · 2 CHỖ',
    seatGroup: 'couple',
    isStudent: true,
  },
};

const TICKET_CATEGORY_ORDER: readonly TicketCategory[] = [
  'adult',
  'student',
  'adultCouple',
  'studentCouple',
];

export function getSeatGroupKind(seat: SeatItem): SeatGroupKind {
  return seat.seatCount === 2 ? 'couple' : 'single';
}

export function seatGroupLabel(group: SeatGroupKind): string {
  return group === 'couple' ? 'Ghế đôi' : 'Ghế đơn';
}

export function ticketCategoryLabel(
  seatCount: 1 | 2,
  isStudent: boolean,
): string {
  if (seatCount === 2) {
    return isStudent ? ticketLabels.studentCouple : ticketLabels.adultCouple;
  }
  return isStudent ? ticketLabels.student : ticketLabels.adult;
}

export function seatUnitPriceVnd(seat: SeatItem, isStudent: boolean): number {
  return isStudent ? (seat.studentPriceVnd ?? seat.priceVnd) : seat.priceVnd;
}

export function buildTicketTypeOptions(
  seats: readonly SeatItem[],
): TicketTypeOption[] {
  const single =
    seats.find((seat) => seat.seatCount === 1 && seat.type === 'standard') ??
    seats.find((seat) => seat.seatCount === 1);
  const couple = seats.find((seat) => seat.seatCount === 2);
  const options: TicketTypeOption[] = [];
  for (const id of TICKET_CATEGORY_ORDER) {
    const meta = TICKET_CATEGORY_META[id];
    const sample = meta.seatGroup === 'couple' ? couple : single;
    if (!sample) continue;
    options.push({
      id,
      label: ticketLabels[id],
      occupancyLabel: meta.occupancyLabel,
      seatGroup: meta.seatGroup,
      isStudent: meta.isStudent,
      unitSize: meta.seatGroup === 'couple' ? 2 : 1,
      priceVnd: seatUnitPriceVnd(sample, meta.isStudent),
    });
  }
  return options;
}

export function countRequestedTicketUnits(
  quantities: TicketQuantities,
): number {
  return (
    quantities.adult +
    quantities.student +
    (quantities.adultCouple + quantities.studentCouple) * 2
  );
}

function requestedGroups(quantities: TicketQuantities) {
  return {
    single: quantities.adult + quantities.student,
    couple: quantities.adultCouple + quantities.studentCouple,
  };
}

function groupSelectedSeats(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
): { kind: SeatGroupKind; ids: string[] }[] {
  const seatById = new Map(seats.map((seat) => [seat.id, seat]));
  const groups = new Map<string, { kind: SeatGroupKind; ids: string[] }>();
  for (const id of selectedIds) {
    const seat = seatById.get(id);
    if (!seat) continue;
    const key = seat.pairId ?? seat.id;
    const group = groups.get(key);
    if (group) group.ids.push(id);
    else groups.set(key, { kind: getSeatGroupKind(seat), ids: [id] });
  }
  return [...groups.values()];
}

export function countSelectedSeatsByGroup(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
): Record<SeatGroupKind, number> {
  const counts = { single: 0, couple: 0 };
  for (const group of groupSelectedSeats(seats, selectedIds)) {
    counts[group.kind] += 1;
  }
  return counts;
}

export function assignStudentSeatIds(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
  quantities: TicketQuantities,
): string[] {
  const adultLeft = {
    single: quantities.adult,
    couple: quantities.adultCouple,
  };
  const studentIds: string[] = [];
  for (const group of groupSelectedSeats(seats, selectedIds)) {
    if (adultLeft[group.kind] > 0) {
      adultLeft[group.kind] -= 1;
    } else {
      studentIds.push(...group.ids);
    }
  }
  return studentIds;
}

export function quantitiesFromSelectedSeats(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
  studentSeatIds: readonly string[] = [],
): TicketQuantities {
  const studentSet = new Set(studentSeatIds);
  const quantities: TicketQuantities = { ...EMPTY_TICKET_QUANTITIES };
  for (const group of groupSelectedSeats(seats, selectedIds)) {
    const isStudent = group.ids.some((id) => studentSet.has(id));
    if (group.kind === 'couple') {
      quantities[isStudent ? 'studentCouple' : 'adultCouple'] += 1;
    } else {
      quantities[isStudent ? 'student' : 'adult'] += 1;
    }
  }
  return quantities;
}

export function doesSelectionMatchQuantities(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
  quantities: TicketQuantities,
): boolean {
  if (countRequestedTicketUnits(quantities) <= 0) return false;
  const selected = countSelectedSeatsByGroup(seats, selectedIds);
  const requested = requestedGroups(quantities);
  return (
    selected.single === requested.single && selected.couple === requested.couple
  );
}

export function trimSelectedSeatsToQuantities(
  seats: readonly SeatItem[],
  selectedIds: readonly string[],
  quantities: TicketQuantities,
): string[] {
  const left = requestedGroups(quantities);
  const keptIds: string[] = [];
  for (const group of groupSelectedSeats(seats, selectedIds)) {
    if (left[group.kind] <= 0) continue;
    left[group.kind] -= 1;
    keptIds.push(...group.ids);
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
    const group = getSeatGroupKind(target);
    const requested = requestedGroups(targetQuantities)[group];
    const currentByGroup = countSelectedSeatsByGroup(seats, selectedIds);
    if (requested <= 0) {
      return {
        nextSelectedIds: [...selectedIds],
        error: `Bạn chưa chọn số lượng vé ${seatGroupLabel(group)}.`,
      };
    }
    if (currentByGroup[group] >= requested) {
      return {
        nextSelectedIds: [...selectedIds],
        error: `Bạn đã chọn đủ ${requested} vé ${seatGroupLabel(group)}.`,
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
  studentSeatIds: readonly string[] = [],
): number {
  const selectedSet = new Set(selectedIds);
  const studentSet = new Set(studentSeatIds);
  return seats.reduce(
    (sum, seat) =>
      selectedSet.has(seat.id)
        ? sum + seatUnitPriceVnd(seat, studentSet.has(seat.id))
        : sum,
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

export function seatStatusLabel(
  status: SeatStatus,
  isSelected: boolean,
): string {
  if (isSelected) return 'Đang chọn';
  switch (status) {
    case 'available':
      return 'Trống';
    case 'held_by_me':
      return 'Bạn đang giữ';
    case 'held_by_other':
      return 'Đang được giữ';
    case 'sold':
      return 'Đã bán';
    case 'unavailable':
      return 'Không khả dụng';
  }
}
