import type { Knex } from 'knex';
import { BookingsError } from './bookings.errors';
import { lockBookableShowtime } from './showtime-booking-lock';
import type { ConfirmedCheckInRecord } from './bookings.repository.types';

export async function confirmTicketCheckInAtomic(
  database: Knex,
  input: {
    ticketCode: string;
    showtimeId: string;
    cinemaId: string;
    staffId: string;
  },
): Promise<ConfirmedCheckInRecord> {
  return database.transaction(async (trx) => {
    await lockBookableShowtime(trx, input.showtimeId, true);
    const normalizedCode = input.ticketCode.trim();
    const candidate = await trx('tickets')
      .whereRaw('UPPER(ticket_code) = UPPER(?)', [normalizedCode])
      .first<{ id: string; booking_id: string }>('id', 'booking_id');
    if (!candidate) {
      throw new BookingsError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy mã vé.');
    }

    const booking = await trx('bookings')
      .where({ id: candidate.booking_id })
      .forUpdate()
      .first<{
        id: string;
        booking_code: string;
        status: string;
        showtime_id: string;
      }>();
    if (!booking) {
      throw new BookingsError(
        404,
        'TICKET_NOT_FOUND',
        'Không tìm thấy đơn của vé.',
      );
    }
    const ticket = await trx('tickets')
      .where({ id: candidate.id, booking_id: booking.id })
      .forUpdate()
      .first<{ id: string; ticket_code: string; status: string }>();
    if (!ticket) {
      throw new BookingsError(404, 'TICKET_NOT_FOUND', 'Không tìm thấy mã vé.');
    }
    if (booking.status !== 'confirmed') {
      throw new BookingsError(
        409,
        'PAYMENT_NOT_CONFIRMED',
        'Đơn chưa được xác nhận thanh toán.',
      );
    }
    if (booking.showtime_id !== input.showtimeId) {
      throw new BookingsError(
        409,
        'WRONG_SHOWTIME',
        'Vé không thuộc suất chiếu đang soát.',
      );
    }
    if (ticket.status === 'voided') {
      throw new BookingsError(409, 'TICKET_VOIDED', 'Vé đã bị vô hiệu hóa.');
    }
    if (ticket.status === 'used') {
      throw new BookingsError(409, 'ALREADY_USED', 'Vé này đã được check-in.');
    }
    if (ticket.status !== 'valid') {
      throw new BookingsError(
        409,
        'TICKET_INVALID',
        'Trạng thái vé không hợp lệ.',
      );
    }

    const existingCheckIn = await trx('check_ins')
      .where({ ticket_id: ticket.id })
      .first('id');
    if (existingCheckIn) {
      throw new BookingsError(409, 'ALREADY_USED', 'Vé này đã được check-in.');
    }
    const clockResult = (await trx.raw(
      'SELECT clock_timestamp() AS server_now',
    )) as { rows: Array<{ server_now: Date | string }> };
    const serverNowValue = clockResult.rows[0]?.server_now;
    if (!serverNowValue)
      throw new Error('PostgreSQL did not return server time');
    const checkedInAt = new Date(serverNowValue);
    const seatRows = await trx('tickets as t')
      .join('booking_seats as bs', 'bs.id', 't.booking_seat_id')
      .where({ 't.id': ticket.id })
      .orderBy('bs.seat_code', 'asc')
      .select('bs.seat_code');
    const seatCodes = seatRows.map((row) => String(row.seat_code));
    if (seatCodes.length === 0) {
      throw new BookingsError(
        409,
        'TICKET_INVALID',
        'Vé không gắn với ghế hợp lệ.',
      );
    }

    await trx('check_ins').insert({
      ticket_id: ticket.id,
      booking_id: booking.id,
      cinema_id: input.cinemaId,
      showtime_id: input.showtimeId,
      checked_in_by: input.staffId,
      checked_in_at: checkedInAt,
    });
    await trx('tickets').where({ id: ticket.id }).update({ status: 'used' });
    return {
      ticketCode: ticket.ticket_code,
      bookingCode: booking.booking_code,
      seatCodes,
      checkInStatus: 'checked_in',
      checkedInAtIso: checkedInAt.toISOString(),
    };
  });
}
