import type { Knex } from 'knex';
import { BookingsError } from './bookings.errors';

/** Always acquired before hold/booking locks; serializes sales with incident cancellation. */
export async function lockBookableShowtime(
  trx: Knex.Transaction,
  showtimeId: string,
  forCheckIn = false,
) {
  // Cinemas showtimes use UUID keys; external/legacy text layouts have no local row.
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      showtimeId,
    )
  )
    return;
  const row = await trx('showtimes')
    .whereRaw('id::text = ?', [showtimeId])
    .forShare()
    .first<{ status: string }>('status');
  // Legacy seeded layouts can have a text id without a cinemas row.
  if (
    row &&
    !(forCheckIn ? ['on_sale', 'started'] : ['on_sale']).includes(row.status)
  ) {
    throw new BookingsError(
      409,
      'ONLINE_SALES_CLOSED',
      'Suất chiếu đã ngừng phục vụ; không thể đặt vé hoặc check-in.',
    );
  }
}
