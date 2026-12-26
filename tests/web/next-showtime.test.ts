import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showtimesApi } from '../../apps/web/src/features/movies/api/showtimes-api';

const MOVIE_ID = '00000000-0000-4000-8000-000000000301';
const ROOM_ID = '00000000-0000-4000-8000-000000000501';
const CINEMA_ID = '00000000-0000-4000-8000-000000000402';
const FIRST_START = Date.parse('2026-12-27T03:00:00Z');
const MINUTE = 60_000;

type Options = { closed?: boolean; priced?: boolean };

function showtime(index: number, { closed = false, priced = true }: Options) {
  const startsAt = FIRST_START + index * MINUTE;
  return {
    id: `00000000-0000-4000-9000-${String(index).padStart(12, '0')}`,
    movieId: MOVIE_ID,
    movieTitle: 'Mùa Hoa Đá',
    ageRating: 'P',
    durationMinutes: 100,
    posterUrl: null,
    roomId: ROOM_ID,
    roomName: 'Phòng 1',
    cinemaId: CINEMA_ID,
    cinemaName: 'SkyCinema Hải Châu',
    format: '2D',
    status: 'on_sale',
    capacityAtSale: 40,
    startsAtIso: new Date(startsAt).toISOString(),
    endsAtIso: new Date(startsAt + 100 * MINUTE).toISOString(),
    minPriceVnd: priced ? 75000 : null,
    onlineBookingClosed: closed,
    prices: priced ? { standard: 75000 } : {},
  };
}

function showtimes(count: number, options: Options, from = 0) {
  return Array.from({ length: count }, (_, index) =>
    showtime(from + index, options),
  );
}

let rows: ReturnType<typeof showtime>[] = [];
let total: number | null = null;
const pages: number[] = [];

beforeEach(() => {
  total = null;
  pages.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const query = new URL(input, 'http://localhost').searchParams;
      const page = Number(query.get('page'));
      const pageSize = Number(query.get('pageSize'));
      expect(query.get('movieId')).toBe(MOVIE_ID);
      pages.push(page);
      return new Response(
        JSON.stringify({
          data: rows.slice((page - 1) * pageSize, page * pageSize),
          pagination: { page, pageSize, total: total ?? rows.length },
        }),
      );
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('nearest showtime of a movie', () => {
  it('stops at the first page that has a bookable showtime', async () => {
    rows = [...showtimes(3, { closed: true }), ...showtimes(47, {}, 3)];
    const next = await showtimesApi.nextForMovie(MOVIE_ID);
    expect(next).toEqual({
      id: rows[3]?.id,
      startsAt: rows[3]?.startsAtIso,
      cinemaName: 'SkyCinema Hải Châu',
    });
    expect(pages).toEqual([1]);
  });

  it('reads the next page when the first 20 showtimes are closed', async () => {
    rows = [...showtimes(20, { closed: true }), ...showtimes(5, {}, 20)];
    const next = await showtimesApi.nextForMovie(MOVIE_ID);
    expect(next?.id).toBe(rows[20]?.id);
    expect(pages).toEqual([1, 2]);
  });

  it('skips pages of showtimes without a price', async () => {
    rows = [
      ...showtimes(20, { closed: true }),
      ...showtimes(20, { priced: false }, 20),
      ...showtimes(1, {}, 40),
    ];
    const next = await showtimesApi.nextForMovie(MOVIE_ID);
    expect(next?.id).toBe(rows[40]?.id);
    expect(pages).toEqual([1, 2, 3]);
  });

  it('returns null after reading every page', async () => {
    rows = showtimes(40, { closed: true });
    expect(await showtimesApi.nextForMovie(MOVIE_ID)).toBeNull();
    expect(pages).toEqual([1, 2]);
  });

  it('returns null when the movie has no showtime', async () => {
    rows = [];
    expect(await showtimesApi.nextForMovie(MOVIE_ID)).toBeNull();
    expect(pages).toEqual([1]);
  });

  it('stops at an empty page even when the total is larger', async () => {
    rows = showtimes(20, { closed: true });
    total = 60;
    expect(await showtimesApi.nextForMovie(MOVIE_ID)).toBeNull();
    expect(pages).toEqual([1, 2]);
  });
});
