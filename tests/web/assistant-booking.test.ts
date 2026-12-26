import { describe, expect, it } from 'vitest';
import {
  combosByCount,
  combosForPeople,
  sumLines,
  ticketLine,
} from '../../apps/web/src/features/assistant/assistant-budget';
import {
  countFreePlaces,
  pickSeats,
  type Seat,
} from '../../apps/web/src/features/assistant/assistant-seats';
import {
  bookingPlan,
  parseConversation,
  parseQuestion,
} from '../../apps/web/src/features/assistant/assistant-intent';

const ROWS = ['A', 'B', 'C', 'D', 'E', 'F'];
const COLUMNS = [1, 2, 3, 4, 6, 7, 8, 9];

function room(taken: string[] = []): Seat[] {
  const singles = ROWS.slice(0, 5).flatMap((row) =>
    COLUMNS.map((col, index) => ({
      code: `${row}${index + 1}`,
      row,
      col,
      type: row < 'D' ? ('standard' as const) : ('vip' as const),
      seatCount: 1 as const,
      priceVnd: row < 'D' ? 70_000 : 90_000,
    })),
  );
  const couples = [1, 2, 4, 5].map((col, index) => ({
    code: `F${index * 2 + 1}-F${index * 2 + 2}`,
    row: 'F',
    col,
    type: 'couple' as const,
    seatCount: 2 as const,
    priceVnd: 170_000,
  }));
  return [...singles, ...couples].map((seat) => ({
    ...seat,
    status: taken.includes(seat.code)
      ? ('sold' as const)
      : ('available' as const),
  }));
}

const rowsOf = (letters: string) =>
  room()
    .map((seat) => seat.code)
    .filter((code) => letters.includes(code[0] ?? ''));
const pick = (
  count: number,
  taken: string[] = [],
  type: Seat['type'] | null = null,
) =>
  pickSeats(ROWS, room(taken), { count, type })?.groups.map((group) =>
    group.map((seat) => seat.code),
  );

describe('seats next to each other', () => {
  it('prefers the middle of the room', () => {
    expect(pick(2)).toEqual([['D3', 'D4']]);
  });

  it('never seats a couple across the aisle', () => {
    const onlyAisle = rowsOf('ABCDEF').filter(
      (code) => !['D4', 'D5'].includes(code),
    );
    expect(pick(2, onlyAisle)).toBeUndefined();
  });

  it('skips seats that are sold, held or under repair', () => {
    const seats = room().map((seat) =>
      seat.code === 'D3'
        ? { ...seat, status: 'held_by_other' as const }
        : seat.code === 'D6'
          ? { ...seat, status: 'unavailable' as const }
          : seat,
    );
    const codes = pickSeats(ROWS, seats, { count: 2, type: 'vip' })?.seats.map(
      (seat) => seat.code,
    );
    expect(codes).toEqual(['E3', 'E4']);
  });

  it('splits a large group into two nearby groups', () => {
    expect(pick(6)).toEqual([
      ['D2', 'D3', 'D4'],
      ['D5', 'D6', 'D7'],
    ]);
    expect(pick(5)?.flat()).toHaveLength(5);
    expect(new Set(pick(8)?.flat()).size).toBe(8);
  });

  it('only gives neighbouring rows when it splits', () => {
    const taken = rowsOf('BCDEF').concat(['A5', 'A6', 'A7', 'A8']);
    expect(pick(6, taken)).toBeUndefined();
  });

  it('falls back to couple seats for an even number', () => {
    const noSingles = rowsOf('ABCDE');
    expect(pick(2, noSingles)?.flat()).toHaveLength(1);
    expect(pick(3, noSingles)).toBeUndefined();
    expect(pick(4, [], 'couple')).toEqual([['F1-F2', 'F3-F4']]);
  });

  it('keeps the asked seat type and adds the real prices', () => {
    const found = pickSeats(ROWS, room(), { count: 3, type: 'standard' });
    expect(found?.seats.every((seat) => seat.type === 'standard')).toBe(true);
    expect(found?.totalVnd).toBe(210_000);
  });

  it('counts a couple seat as two places', () => {
    expect(countFreePlaces(room())).toBe(48);
    expect(countFreePlaces(room(['A1', 'F1-F2']))).toBe(45);
  });
});

describe('cost of a group', () => {
  const solo = {
    id: '1',
    name: 'Combo một người',
    description: '',
    priceVnd: 60_000,
  };
  const duo = {
    id: '2',
    name: 'Combo hai người',
    description: '',
    priceVnd: 90_000,
  };
  const prices = { standard: 70_000, vip: 90_000, couple: 170_000 };

  it('sells couple seats by the pair', () => {
    expect(ticketLine(prices, 4)?.amountVnd).toBe(280_000);
    expect(ticketLine(prices, 3, 'couple')).toEqual({
      label: '2 ghế đôi',
      amountVnd: 340_000,
    });
    expect(ticketLine({}, 2, 'vip')).toBeNull();
  });

  it('finds the cheapest combos that serve everyone', () => {
    expect(combosForPeople([solo, duo], 1)).toEqual([
      { label: '1 Combo một người', amountVnd: 60_000 },
    ]);
    expect(combosForPeople([solo, duo], 4)).toEqual([
      { label: '2 Combo hai người', amountVnd: 180_000 },
    ]);
    expect(sumLines(combosForPeople([solo, duo], 3))).toBe(150_000);
    expect(combosForPeople([], 2)).toEqual([]);
  });

  it('keeps the number of combos the customer asked for', () => {
    expect(combosByCount([solo, duo], 2, 4)).toEqual([
      { label: '2 Combo hai người', amountVnd: 180_000 },
    ]);
    expect(combosByCount([solo, duo], 2, 2)).toEqual([
      { label: '2 Combo một người', amountVnd: 120_000 },
    ]);
  });
});

describe('questions about seats and money', () => {
  const context = {
    today: '2026-12-22',
    movies: [
      { id: 'dune', title: 'Dune: Hành Tinh Cát' },
      { id: 'jumanji', title: 'Jumanji: Thế Giới Đảo Chiều' },
    ],
    cinemas: [{ id: 'cg', name: 'SkyCinema Cầu Giấy' }],
    genres: [],
  };
  const planOf = (question: string) => {
    const parsed = parseQuestion(question, context);
    return parsed.kind === 'action' ? 'action' : bookingPlan(parsed);
  };

  it.each([
    ['Suất 19:30 còn 2 ghế cạnh nhau không?', 'seats'],
    ['Tìm giúp mình 3 ghế liền nhau phim Dune', 'seats'],
    ['Ghế gần giữa', 'seats'],
    ['Còn ghế đôi không?', 'seats'],
    ['Dune tối nay còn ghế không?', 'seats'],
    ['Tối nay còn ghế không?', null],
    ['4 người xem Dune hết bao nhiêu, thêm 2 combo?', 'quote'],
    ['Giá vé cho 3 người', 'quote'],
    ['Có 300 nghìn cho 2 người', 'budget'],
    ['Suất nào dưới 100k', 'budget'],
    ['Combo cho 2 người', 'combos'],
    ['Combo nào rẻ nhất?', 'combos'],
    ['Giá vé bao nhiêu?', null],
    ['Phim đi với 4 người bạn', null],
    ['Thứ 2 cho bé xem phim gì?', null],
    ['Đặt vé giúp tôi 2 người', 'action'],
  ])('%s', (question, plan) => {
    expect(planOf(question)).toBe(plan);
  });

  it('reads people, money and clock times', () => {
    const read = (question: string) => parseQuestion(question, context);
    expect(read('Hai người hết bao nhiêu').people).toBe(2);
    expect(read('Còn 2 ghế đôi không').people).toBe(4);
    expect(read('Thứ 2 cho 4 người').people).toBe(4);
    expect(read('Có 300.000đ').budget).toBe(300_000);
    expect(read('Có 1,5 triệu').budget).toBe(1_500_000);
    expect(read('Có 250k').budget).toBe(250_000);
    expect(read('Phim năm 2026').budget).toBeNull();
    expect(read('Suất 7h30 tối').atTime).toBe('19:30');
    expect(read('Suất 19:30').atTime).toBe('19:30');
    expect(read('Suất sau 19h').atTime).toBeNull();
  });

  it('keeps the movie and the time through the next questions', () => {
    const read = (...questions: string[]) =>
      parseConversation(
        questions.at(-1) ?? '',
        questions.slice(0, -1),
        context,
      );
    expect(
      read('Lịch chiếu Dune ngày mai', 'Suất 19:30 còn 2 ghế cạnh nhau không?'),
    ).toMatchObject({ movieId: 'dune', date: '2026-12-23', atTime: '19:30' });
    expect(
      read('2 ghế cạnh nhau phim Dune lúc 19:30', '4 ghế cạnh nhau phim Dune'),
    ).toMatchObject({ people: 4, atTime: '19:30' });
    expect(
      read('4 người xem Dune hết bao nhiêu?', 'Thêm combo thì sao?'),
    ).toMatchObject({ people: 4, movieId: 'dune', wantsCombos: true });
    expect(
      read(
        '2 ghế cạnh nhau phim Dune lúc 19:30',
        '2 ghế cạnh nhau phim Jumanji',
      ),
    ).toMatchObject({ movieId: 'jumanji', atTime: null });
  });

  it('looks for seats once the customer names the movie', () => {
    const plan = (answer: string) =>
      bookingPlan(parseConversation(answer, ['3 ghế cạnh nhau'], context));
    expect(plan('Dune')).toBe('seats');
    expect(plan('Dune tối mai')).toBe('seats');
    expect(plan('Lịch chiếu Dune')).toBeNull();
    expect(plan('Phim nào đang chiếu?')).toBeNull();
    expect(parseConversation('Dune', ['3 ghế cạnh nhau'], context).people).toBe(
      3,
    );
  });
});
