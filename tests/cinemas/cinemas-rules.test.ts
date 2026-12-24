import { describe, it, expect } from 'vitest';
import {
  numberRoomSeats,
  saveRoomSeatsSchema,
  MAX_LAYOUT_SEATS,
  priceSheetSchema,
  MAX_CINEMA_UNIT_PRICE,
  comboInputSchema,
  showtimeInputSchema,
  showtimePatchSchema,
  scheduleQuerySchema,
  type SeatPosition,
} from '@skycinema/contracts';

const cinemaId = '00000000-0000-4000-8000-000000000401';
const seat: SeatPosition = { row: 'A', col: 1, type: 'standard' };
const sheet = { standard: 75000, vip: 95000, couple: 190000 };

describe('Physical layout rules', () => {
  it('numbers rows in auditorium order and restarts numbering after each row', () => {
    const seats = [{ ...seat, row: 'AA' }, { ...seat, row: 'Z' }, seat];
    expect(numberRoomSeats(seats).map((s) => s.code)).toEqual([
      'A1',
      'Z1',
      'AA1',
    ]);
    expect(seats[0].row).toBe('AA');
  });
  it('leaves aisles unnumbered and preserves the VIP position', () => {
    expect(
      numberRoomSeats([seat, { ...seat, type: 'vip', col: 4 }])[1],
    ).toMatchObject({ col: 4, code: 'A2', type: 'vip' });
  });
  it('reserves two ticket numbers for a couple even under maintenance', () => {
    expect(
      numberRoomSeats([
        { ...seat, type: 'couple', isAvailable: false },
        { ...seat, col: 2 },
      ]).map((s) => s.code),
    ).toEqual(['A1-A2', 'A3']);
  });
  it('rejects duplicate positions even across seat types', () => {
    expect(
      saveRoomSeatsSchema.safeParse({
        version: 1,
        seats: [seat, { ...seat, type: 'vip' }],
      }).success,
    ).toBe(false);
  });
  it('accepts a full layout and rejects an extra position', () => {
    const seats = Array.from({ length: MAX_LAYOUT_SEATS }, (_, i) => ({
      ...seat,
      row: String.fromCharCode(65 + Math.floor(i / 100)),
      col: (i % 100) + 1,
    }));
    expect(saveRoomSeatsSchema.safeParse({ version: 0, seats }).success).toBe(
      true,
    );
    expect(
      saveRoomSeatsSchema.safeParse({
        version: 0,
        seats: [...seats, { ...seat, row: 'ZZ' }],
      }).success,
    ).toBe(false);
  });
});
describe('Showtime and catalog rules', () => {
  it.each([0, -1, 1.5, MAX_CINEMA_UNIT_PRICE + 1])(
    'rejects an invalid ticket price of %s',
    (vip) => {
      expect(priceSheetSchema.safeParse({ ...sheet, vip }).success).toBe(false);
    },
  );
  it('allows the maximum supported VND price', () => {
    expect(
      priceSheetSchema.safeParse({ ...sheet, couple: MAX_CINEMA_UNIT_PRICE })
        .success,
    ).toBe(true);
  });
  it('rejects missing couple prices', () => {
    expect(priceSheetSchema.safeParse({ standard: 1, vip: 1 }).success).toBe(
      false,
    );
  });
  it('requires an explicit offset on the start time', () => {
    const screening = {
      roomId: cinemaId,
      movieId: cinemaId,
      format: '2D',
      startsAtIso: '2030-01-01T15:00:00',
    };
    expect(showtimeInputSchema.safeParse(screening).success).toBe(false);
    expect(
      showtimeInputSchema.safeParse({
        ...screening,
        startsAtIso: screening.startsAtIso + '+07:00',
      }).success,
    ).toBe(true);
  });
  it('rejects changing a room in the same operation as opening sales', () => {
    expect(
      showtimePatchSchema.safeParse({ roomId: cinemaId, status: 'on_sale' })
        .success,
    ).toBe(false);
  });
  it('checks leap days and the public page size', () => {
    expect(scheduleQuerySchema.safeParse({ date: '2027-02-29' }).success).toBe(
      false,
    );
    expect(
      scheduleQuerySchema.safeParse({ date: '2028-02-29', pageSize: '100' })
        .success,
    ).toBe(true);
    expect(scheduleQuerySchema.safeParse({ pageSize: '101' }).success).toBe(
      false,
    );
  });
  it('normalizes combo names and rejects invalid codes', () => {
    const combo = { cinemaId, name: ' Solo ', code: 'SOLO-1', priceVnd: 65000 };
    expect(comboInputSchema.parse(combo)).toMatchObject({
      name: 'Solo',
      isActive: true,
    });
    expect(
      comboInputSchema.safeParse({ ...combo, code: 'SOLO--1' }).success,
    ).toBe(false);
  });
});
