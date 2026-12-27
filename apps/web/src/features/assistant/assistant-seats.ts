import type { SeatItem, SeatType } from '../bookings/seat-map-logic';
import type { TicketGroup } from './assistant-budget';

export type Seat = Pick<
  SeatItem,
  | 'code'
  | 'row'
  | 'col'
  | 'type'
  | 'status'
  | 'priceVnd'
  | 'studentPriceVnd'
  | 'seatCount'
>;
export type SeatPick = { groups: Seat[][]; seats: Seat[] };
export type SeatWish = { count: number; type: SeatType | null };

type Run = { seats: Seat[]; rowIndex: number; from: number; cost: number };

const BEST_ROW_RATIO = 0.6;
const ROW_JUMP_COST = 0.4;
const COLUMN_GAP_COST = 0.15;

const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

function findRuns(
  rows: readonly string[],
  seats: readonly Seat[],
  size: number,
  accepts: (type: SeatType) => boolean,
): Run[] {
  const lastRow = Math.max(rows.length - 1, 1);
  return rows.flatMap((row, rowIndex) => {
    const rowSeats = seats
      .filter((seat) => seat.row === row)
      .sort((a, b) => a.col - b.col);
    const first = rowSeats[0]?.col ?? 0;
    const last = rowSeats.at(-1)?.col ?? 0;
    const middle = (first + last) / 2;
    const halfWidth = Math.max((last - first) / 2, 1);
    const rowCost =
      Math.abs(rowIndex - (rows.length - 1) * BEST_ROW_RATIO) / lastRow;

    return rowSeats.flatMap((start, index) => {
      const run = rowSeats.slice(index, index + size);
      const isUsable =
        run.length === size &&
        run.every(
          (seat, offset) =>
            seat.status === 'available' &&
            accepts(seat.type) &&
            seat.col === start.col + offset,
        );
      if (!isUsable) return [];
      const centre = average(run.map((seat) => seat.col));
      return {
        seats: run,
        rowIndex,
        from: start.col,
        cost: rowCost + Math.abs(centre - middle) / halfWidth,
      };
    });
  });
}

function cheapestRun(runs: Run[]) {
  return runs.reduce<Run | null>(
    (best, run) => (best && best.cost <= run.cost ? best : run),
    null,
  );
}

function columnGap(a: Run, b: Run) {
  return Math.max(
    b.from - (a.from + a.seats.length),
    a.from - (b.from + b.seats.length),
  );
}

function findSplit(
  rows: readonly string[],
  seats: readonly Seat[],
  count: number,
  accepts: (type: SeatType) => boolean,
) {
  const large = findRuns(rows, seats, Math.ceil(count / 2), accepts);
  const small = findRuns(rows, seats, Math.floor(count / 2), accepts);
  let best: { runs: [Run, Run]; cost: number } | null = null;
  for (const a of large) {
    for (const b of small) {
      const rowGap = Math.abs(a.rowIndex - b.rowIndex);
      const gap = columnGap(a, b);
      if (rowGap > 1 || (rowGap === 0 && gap < 0)) continue;
      const cost =
        a.cost +
        b.cost +
        rowGap * ROW_JUMP_COST +
        Math.max(gap, 0) * COLUMN_GAP_COST;
      if (!best || cost < best.cost) best = { runs: [a, b], cost };
    }
  }
  return (
    best?.runs.sort((a, b) => a.rowIndex - b.rowIndex || a.from - b.from) ??
    null
  );
}

function toPick(runs: Run[]): SeatPick {
  const groups = runs.map((run) => run.seats);
  return { groups, seats: groups.flat() };
}

export function pickSeats(
  rows: readonly string[],
  seats: readonly Seat[],
  { count, type }: SeatWish,
): SeatPick | null {
  const pairs = () =>
    cheapestRun(
      findRuns(rows, seats, Math.ceil(count / 2), (kind) => kind === 'couple'),
    );
  if (type === 'couple') {
    const run = pairs();
    return run && toPick([run]);
  }
  const accepts = (kind: SeatType) =>
    type ? kind === type : kind !== 'couple';
  const run = cheapestRun(findRuns(rows, seats, count, accepts));
  if (run) return toPick([run]);
  const split = count > 2 ? findSplit(rows, seats, count, accepts) : null;
  if (split) return toPick(split);
  const couples = type === null && count % 2 === 0 ? pairs() : null;
  return couples && toPick([couples]);
}

export function ticketTotal(
  seats: readonly Seat[],
  { people, students }: TicketGroup,
) {
  let left = students === people ? Infinity : students;
  return seats.reduce((sum, seat) => {
    if (seat.studentPriceVnd === undefined || left < seat.seatCount) {
      return sum + seat.priceVnd;
    }
    left -= seat.seatCount;
    return sum + seat.studentPriceVnd;
  }, 0);
}

export function countFreePlaces(seats: readonly Seat[]) {
  return seats.reduce(
    (sum, seat) => (seat.status === 'available' ? sum + seat.seatCount : sum),
    0,
  );
}
