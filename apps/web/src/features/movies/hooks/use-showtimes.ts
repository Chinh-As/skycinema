import { useQuery } from '@tanstack/react-query';
import { showtimesApi, type ShowtimeListParams } from '../api/showtimes-api';
import { cinemaKeys, showtimeKeys } from './query-keys';

export function useShowtimes(
  params: ShowtimeListParams,
  { enabled = true }: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: showtimeKeys.list(params),
    queryFn: () => showtimesApi.list(params),
    enabled,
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
