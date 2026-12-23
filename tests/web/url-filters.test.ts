import { describe, expect, it } from 'vitest';
import {
  applyFilterChanges,
  dateOptionLabel,
  hasActiveFilters,
  parseMovieFilters,
  timeSlotOfHour,
} from '../../apps/web/src/features/movies/movie-filters';
import {
  applyShowtimeChanges,
  parseShowtimeFilters,
  firstShowtimeDate,
  resolveDate,
} from '../../apps/web/src/features/movies/showtime-filters';

const params = (query: string) => new URLSearchParams(query);

describe('movie filters on the URL', () => {
  it('reads valid params', () => {
    expect(
      parseMovieFilters(
        params(
          'q=%20m%C3%A2y%20&cinema=demo-cinema-01&date=2026-12-20&format=IMAX&slot=evening&tab=coming-soon&page=3',
        ),
      ),
    ).toEqual({
      q: 'mây',
      cinemaId: 'demo-cinema-01',
      date: '2026-12-20',
      format: 'IMAX',
      timeSlot: 'evening',
      releaseState: 'coming-soon',
      page: 3,
    });
  });

  it('falls back to defaults for invalid params', () => {
    expect(
      parseMovieFilters(
        params(
          'cinema=<script>&date=20-12-2026&format=4DX&slot=noon&tab=x&page=-2',
        ),
      ),
    ).toEqual({
      q: '',
      cinemaId: null,
      date: null,
      format: null,
      timeSlot: null,
      releaseState: 'now-showing',
      page: 1,
    });
    expect(parseMovieFilters(params('page=1.5')).page).toBe(1);
    expect(parseMovieFilters(params(`q=${'a'.repeat(150)}`)).q).toHaveLength(
      100,
    );
  });

  it('resets the page when a filter changes and drops default values', () => {
    const next = applyFilterChanges(params('page=4&tab=coming-soon&x=1'), {
      format: '3D',
      releaseState: 'now-showing',
    });
    expect(next.get('format')).toBe('3D');
    expect(next.has('page')).toBe(false);
    expect(next.has('tab')).toBe(false);
    expect(next.get('x')).toBe('1');
  });

  it('keeps the requested page when only the page changes', () => {
    expect(applyFilterChanges(params('q=a'), { page: 2 }).toString()).toBe(
      'q=a&page=2',
    );
    expect(
      applyFilterChanges(params('q=a&page=2'), { page: 1 }).has('page'),
    ).toBe(false);
  });

  it('knows when filters are active', () => {
    expect(hasActiveFilters(parseMovieFilters(params('tab=coming-soon')))).toBe(
      false,
    );
    expect(hasActiveFilters(parseMovieFilters(params('slot=late')))).toBe(true);
  });

  it('marks only the current date as today', () => {
    expect(dateOptionLabel('2026-12-18', '2026-12-18')).toBe(
      'Hôm nay, Thứ 6 18/12',
    );
    expect(dateOptionLabel('2026-12-23', '2026-12-18')).toBe('Thứ 4 23/12');
  });

  it('maps hours to time slots', () => {
    expect(timeSlotOfHour(9)).toBe('morning');
    expect(timeSlotOfHour(12)).toBe('afternoon');
    expect(timeSlotOfHour(17)).toBe('evening');
    expect(timeSlotOfHour(23)).toBe('late');
  });
});

describe('showtime filters on the URL', () => {
  it('reads params with movie view as default', () => {
    expect(parseShowtimeFilters(params('view=cinema&date=2026-12-21'))).toEqual(
      {
        cinemaId: null,
        date: '2026-12-21',
        format: null,
        timeSlot: null,
        view: 'cinema',
      },
    );
    expect(parseShowtimeFilters(params('view=other')).view).toBe('movie');
  });

  it('writes only the changed keys and drops the default view', () => {
    const next = applyShowtimeChanges(
      params('view=cinema&cinema=demo-cinema-02'),
      {
        view: 'movie',
        cinemaId: null,
        date: '2026-12-22',
      },
    );
    expect(next.toString()).toBe('date=2026-12-22');
  });

  it('opens a movie on the first date that can still be booked', () => {
    const showtime = (startsAt: string, onlineBookingClosed: boolean) => ({
      id: startsAt,
      movieId: 'm',
      cinemaId: 'c',
      roomName: 'Phòng 1',
      format: '2D' as const,
      startsAt,
      priceFrom: 75_000,
      soldOut: false,
      onlineBookingClosed,
    });
    const closed = showtime('2026-12-23T12:30:00Z', true);
    const open = showtime('2026-12-24T03:00:00Z', false);
    expect(firstShowtimeDate([closed, open])).toBe('2026-12-24');
    expect(firstShowtimeDate([closed])).toBe('2026-12-23');
    expect(firstShowtimeDate([])).toBeNull();
  });

  it('falls back to the first available date', () => {
    const dates = ['2026-12-20', '2026-12-21'];
    expect(resolveDate('2026-12-21', dates)).toBe('2026-12-21');
    expect(resolveDate('2026-12-30', dates)).toBe('2026-12-20');
    expect(resolveDate(null, [])).toBeNull();
  });
});
