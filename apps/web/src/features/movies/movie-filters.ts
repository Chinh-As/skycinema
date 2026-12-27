import { formatDateKeyLabel, toDateKey } from '../../lib/format';
import type { ReleaseState, ShowtimeFormat } from './types';

export const SHOWTIME_FORMATS = [
  '2D',
  '3D',
  'IMAX',
] as const satisfies readonly ShowtimeFormat[];

export const TIME_SLOTS = [
  { value: 'morning', label: 'Sáng (trước 12:00)', fromHour: 0, toHour: 12 },
  {
    value: 'afternoon',
    label: 'Chiều (12:00–17:00)',
    fromHour: 12,
    toHour: 17,
  },
  { value: 'evening', label: 'Tối (17:00–22:00)', fromHour: 17, toHour: 22 },
  { value: 'late', label: 'Khuya (từ 22:00)', fromHour: 22, toHour: 24 },
] as const;

export const RELEASE_TABS = [
  { value: 'now-showing', label: 'Đang chiếu' },
  { value: 'coming-soon', label: 'Sắp chiếu' },
] as const satisfies readonly { value: ReleaseState; label: string }[];

export const MOVIE_SORTS = ['newest', 'latest', 'title', 'duration'] as const;
export type MovieSort = (typeof MOVIE_SORTS)[number];

export const SORT_OPTIONS: Record<
  ReleaseState,
  readonly { value: MovieSort | ''; label: string }[]
> = {
  'now-showing': [
    { value: '', label: 'Suất gần nhất' },
    { value: 'newest', label: 'Mới khởi chiếu' },
    { value: 'title', label: 'Tên A–Z' },
    { value: 'duration', label: 'Thời lượng ngắn nhất' },
  ],
  'coming-soon': [
    { value: '', label: 'Khởi chiếu gần nhất' },
    { value: 'latest', label: 'Khởi chiếu muộn nhất' },
    { value: 'title', label: 'Tên A–Z' },
    { value: 'duration', label: 'Thời lượng ngắn nhất' },
  ],
};

export type TimeSlot = (typeof TIME_SLOTS)[number]['value'];

export type MovieFilters = {
  q: string;
  genreIds: string[];
  cinemaId: string | null;
  date: string | null;
  format: ShowtimeFormat | null;
  timeSlot: TimeSlot | null;
  releaseState: ReleaseState;
  sort: MovieSort | null;
  page: number;
};

const PARAMS = {
  q: 'q',
  genreIds: 'genre',
  cinemaId: 'cinema',
  date: 'date',
  format: 'format',
  timeSlot: 'slot',
  releaseState: 'tab',
  sort: 'sort',
  page: 'page',
} as const satisfies Record<keyof MovieFilters, string>;

export const ID_PATTERN = /^[\w-]{1,64}$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_QUERY_LENGTH = 100;
const MAX_GENRES = 20;
const MAX_PAGE = 1000;

export function pickAllowed<T extends string>(
  value: string | null,
  allowed: readonly T[],
) {
  return value !== null && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

export function timeSlotOfHour(hour: number): TimeSlot {
  return (
    TIME_SLOTS.find((slot) => hour >= slot.fromHour && hour < slot.toHour)
      ?.value ?? 'late'
  );
}

function resolveSort(sort: MovieSort | null, releaseState: ReleaseState) {
  return SORT_OPTIONS[releaseState].some(({ value }) => value === sort)
    ? sort
    : null;
}

function parseGenreIds(value: string | null) {
  const ids = (value ?? '').split(',').filter((id) => ID_PATTERN.test(id));
  return [...new Set(ids)].slice(0, MAX_GENRES);
}

export function parseMovieFilters(params: URLSearchParams): MovieFilters {
  const releaseState =
    params.get(PARAMS.releaseState) === 'coming-soon'
      ? 'coming-soon'
      : 'now-showing';
  const cinemaId = params.get(PARAMS.cinemaId);
  const date = params.get(PARAMS.date);
  const page = Number(params.get(PARAMS.page));
  return {
    q: (params.get(PARAMS.q) ?? '').trim().slice(0, MAX_QUERY_LENGTH),
    genreIds: parseGenreIds(params.get(PARAMS.genreIds)),
    cinemaId: cinemaId && ID_PATTERN.test(cinemaId) ? cinemaId : null,
    date: date && DATE_PATTERN.test(date) ? date : null,
    format: pickAllowed(params.get(PARAMS.format), SHOWTIME_FORMATS),
    timeSlot: pickAllowed(
      params.get(PARAMS.timeSlot),
      TIME_SLOTS.map((slot) => slot.value),
    ),
    releaseState,
    sort: resolveSort(
      pickAllowed(params.get(PARAMS.sort), MOVIE_SORTS),
      releaseState,
    ),
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
  };
}

export function applyFilterChanges(
  current: URLSearchParams,
  changes: Partial<MovieFilters>,
) {
  const next = new URLSearchParams(current);
  const merged = { ...parseMovieFilters(current), ...changes };
  if (!('page' in changes)) merged.page = 1;

  const values: Record<keyof MovieFilters, string | null> = {
    q: merged.q || null,
    genreIds: merged.genreIds.join(',') || null,
    cinemaId: merged.cinemaId,
    date: merged.date,
    format: merged.format,
    timeSlot: merged.timeSlot,
    releaseState:
      merged.releaseState === 'coming-soon' ? merged.releaseState : null,
    sort: resolveSort(merged.sort, merged.releaseState),
    page: merged.page > 1 ? String(merged.page) : null,
  };

  for (const key of Object.keys(PARAMS) as (keyof MovieFilters)[]) {
    const value = values[key];
    if (value) next.set(PARAMS[key], value);
    else next.delete(PARAMS[key]);
  }
  return next;
}

export const CLEARED_SHOWTIME_FILTERS = {
  cinemaId: null,
  date: null,
  format: null,
  timeSlot: null,
} as const satisfies Partial<MovieFilters>;

export type ShowtimeCondition = keyof typeof CLEARED_SHOWTIME_FILTERS;

export const SHOWTIME_CONDITIONS = Object.keys(
  CLEARED_SHOWTIME_FILTERS,
) as ShowtimeCondition[];

export function usesShowtimeFilters(
  filters: Pick<MovieFilters, 'releaseState'>,
) {
  return filters.releaseState === 'now-showing';
}

export function activeShowtimeConditions(filters: MovieFilters) {
  return usesShowtimeFilters(filters)
    ? SHOWTIME_CONDITIONS.filter((key) => filters[key] !== null)
    : [];
}

export function dateOptionLabel(
  dateKey: string,
  today = toDateKey(new Date()),
) {
  const label = formatDateKeyLabel(dateKey);
  return dateKey === today ? `Hôm nay, ${label}` : label;
}
