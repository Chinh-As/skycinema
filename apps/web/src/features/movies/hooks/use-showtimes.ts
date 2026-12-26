import { useQuery } from '@tanstack/react-query';
import type { DemoState } from '../../../hooks/use-demo-state';
import { demoResponse } from '../../../lib/demo-response';
import { showtimesApi, type ShowtimeListParams } from '../api/showtimes-api';
import type { ShowtimeWithMovie } from '../types';
import { cinemaKeys, showtimeKeys } from './query-keys';

const SHOWTIME_FILTER_STALE_TIME_MS = 60_000;

export function useShowtimes(
  params: ShowtimeListParams,
  {
    enabled = true,
    demoState = null,
  }: { enabled?: boolean; demoState?: DemoState | null } = {},
) {
  return useQuery({
    queryKey: demoState
      ? [...showtimeKeys.list(params), { demo: demoState }]
      : showtimeKeys.list(params),
    queryFn: () =>
      demoState
        ? demoResponse<ShowtimeWithMovie[]>(demoState, [])
        : showtimesApi.list(params),
    enabled,

    retry: demoState ? false : undefined,
  });
}

export function useCinemas({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    enabled,
    queryKey: cinemaKeys.all,
    queryFn: showtimesApi.listCinemas,
    staleTime: SHOWTIME_FILTER_STALE_TIME_MS,
  });
}

export function useShowtimeDates() {
  return useQuery({
    queryKey: showtimeKeys.dates(),
    queryFn: showtimesApi.listDates,
    staleTime: SHOWTIME_FILTER_STALE_TIME_MS,
  });
}

export function useNextShowtime(
  movieId: string,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: showtimeKeys.next(movieId),
    queryFn: () => showtimesApi.nextForMovie(movieId),
    staleTime: SHOWTIME_FILTER_STALE_TIME_MS,
    enabled,
  });
}
