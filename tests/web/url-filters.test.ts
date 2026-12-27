import { describe, expect, it } from 'vitest';
import {
  activeShowtimeConditions,
  applyFilterChanges,
  dateOptionLabel,
  parseMovieFilters,
  timeSlotOfHour,
} from '../../apps/web/src/features/movies/movie-filters';
import { movieListParams } from '../../apps/web/src/features/movies/queries';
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
          'q=%20m%C3%A2y%20&cinema=demo-cinema-01&date=2026-12-20&format=IMAX&slot=evening&tab=coming-soon&genre=demo-genre-01,demo-genre-02,demo-genre-01&sort=title&page=3',
        ),
      ),
    ).toEqual({
      q: 'mây',
      genreIds: ['demo-genre-01', 'demo-genre-02'],
      cinemaId: 'demo-cinema-01',
      date: '2026-12-20',
      format: 'IMAX',
      timeSlot: 'evening',
      releaseState: 'coming-soon',
      sort: 'title',
      page: 3,
    });
  });

  it('falls back to defaults for invalid params', () => {
    expect(
      parseMovieFilters(
        params(
          'cinema=<script>&date=20-12-2026&format=4DX&slot=noon&tab=x&genre=%25&sort=price&page=-2',
        ),
      ),
    ).toEqual({
      q: '',
      genreIds: [],
      cinemaId: null,
      date: null,
      format: null,
      timeSlot: null,
      releaseState: 'now-showing',
      sort: null,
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

  it('drops the newest-first order on the coming soon tab', () => {
    const next = applyFilterChanges(params('sort=newest&page=2'), {
      releaseState: 'coming-soon',
    });
    expect(next.toString()).toBe('tab=coming-soon');
    expect(parseMovieFilters(params('tab=coming-soon&sort=newest')).sort).toBe(
      null,
    );
    expect(
      applyFilterChanges(params('sort=title'), {
        releaseState: 'coming-soon',
      }).get('sort'),
    ).toBe('title');
  });

  it('writes many genres to one param', () => {
    const next = applyFilterChanges(params('page=2'), {
      genreIds: ['g1', 'g2'],
    });
    expect(next.get('genre')).toBe('g1,g2');
    expect(next.has('page')).toBe(false);
    expect(applyFilterChanges(next, { genreIds: [] }).has('genre')).toBe(false);
  });

  it('lists the showtime conditions in use', () => {
    const conditions = (query: string) =>
      activeShowtimeConditions(parseMovieFilters(params(query)));
    expect(conditions('slot=late&format=IMAX&genre=g1&q=a')).toEqual([
      'format',
      'timeSlot',
    ]);
    expect(conditions('sort=title')).toEqual([]);
  });

  it('suspends showtime filters on the coming soon tab but keeps the URL', () => {
    const current = applyFilterChanges(params('cinema=c1&format=3D&genre=g1'), {
      releaseState: 'coming-soon',
    });
    expect(current.get('cinema')).toBe('c1');
    const filters = parseMovieFilters(current);
    expect(activeShowtimeConditions(filters)).toEqual([]);
    expect(movieListParams(filters)).toMatchObject({
      cinemaId: null,
      format: null,
      genreIds: ['g1'],
      sort: null,
    });
  });

  it('sorts now showing movies by their next showtime by default', () => {
    expect(movieListParams(parseMovieFilters(params(''))).sort).toBe(
      'nextShowtime',
    );
    expect(
      movieListParams(parseMovieFilters(params('sort=duration'))).sort,
    ).toBe('duration');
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
        movieId: null,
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
