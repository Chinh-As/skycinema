import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DemoState } from '../../../hooks/use-demo-state';
import { demoResponse } from '../../../lib/demo-response';
import { showtimesApi, type ShowtimeListParams } from '../api/showtimes-api';
import type { ShowtimeWithMovie } from '../types';
import { cinemaKeys, showtimeKeys } from './query-keys';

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
    placeholderData: demoState ? undefined : keepPreviousData,
    retry: demoState ? false : undefined,
  });
}

export function useCinemas() {
  return useQuery({
    queryKey: cinemaKeys.all,
    queryFn: showtimesApi.listCinemas,
    staleTime: 5 * 60 * 1000,
  });
}

export function useShowtimeDates() {
  return useQuery({
    queryKey: showtimeKeys.dates(),
    queryFn: showtimesApi.listDates,
    staleTime: 5 * 60 * 1000,
  });
}
