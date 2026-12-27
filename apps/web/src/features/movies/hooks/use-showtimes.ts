import { useQuery } from '@tanstack/react-query';
import type { DemoState } from '../../../hooks/use-demo-state';
import { demoResponse } from '../../../lib/demo-response';
import { showtimesApi, type ShowtimeListParams } from '../api/showtimes-api';
import { showtimeQueries } from '../queries';
import type { ShowtimeWithMovie } from '../types';
import { showtimeKeys } from './query-keys';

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
  return useQuery({ ...showtimeQueries.cinemas(), enabled });
}

export function useShowtimeDates() {
  return useQuery(showtimeQueries.dates());
}

export function useShowtimeMovies() {
  return useQuery(showtimeQueries.movies());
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
