import {
  bookingCombosResponseSchema,
  showtimeSeatsResponseSchema,
} from '@skycinema/contracts';
import { apiRequest } from '../../lib/api';

const ANONYMOUS = { omitAuth: true, credentials: 'omit' } as const;

export async function fetchSeats(showtimeId: string, signal?: AbortSignal) {
  const { data } = await apiRequest(`/showtimes/${showtimeId}/seats`, {
    ...ANONYMOUS,
    schema: showtimeSeatsResponseSchema,
    signal,
  });
  return data;
}

export async function fetchCombos(cinemaId: string, signal?: AbortSignal) {
  const { data } = await apiRequest(`/bookings/combos?cinemaId=${cinemaId}`, {
    ...ANONYMOUS,
    schema: bookingCombosResponseSchema,
    signal,
  });
  return data.combos.filter((combo) => combo.isActive);
}
