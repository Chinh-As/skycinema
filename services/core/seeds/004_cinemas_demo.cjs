const cinemaId = '00000000-0000-4000-8000-000000000401';
const roomId = '00000000-0000-4000-8000-000000000501';

const seats = [
  { code: 'A1', row_label: 'A', column_number: 1, seat_type: 'standard' },
  { code: 'A2', row_label: 'A', column_number: 2, seat_type: 'standard' },
  { code: 'A3', row_label: 'A', column_number: 3, seat_type: 'standard' },
  { code: 'B1', row_label: 'B', column_number: 1, seat_type: 'vip' },
  { code: 'B2', row_label: 'B', column_number: 2, seat_type: 'vip' },
  { code: 'B3', row_label: 'B', column_number: 3, seat_type: 'vip' },
  { code: 'C1-C2', row_label: 'C', column_number: 1, seat_type: 'couple' },
  { code: 'C3-C4', row_label: 'C', column_number: 2, seat_type: 'couple' },
];

exports.seed = async function (knex) {
  await knex.transaction(async (trx) => {
    await trx('cinemas')
      .insert({
        id: cinemaId,
        code: 'DEMO-CINEMA',
        name: 'SkyCinema Nguyễn Trãi',
        address: 'Địa chỉ mẫu, đường Nguyễn Trãi, TP. Hồ Chí Minh',
      })
      .onConflict('id')
      .ignore();

    await trx('rooms')
      .insert({
        id: roomId,
        cinema_id: cinemaId,
        code: 'ROOM-01',
        name: 'Phòng 01',
      })
      .onConflict('id')
      .ignore();

    // Do not restore deleted seats after an administrator has edited this room.
    const room = await trx('rooms')
      .where({ id: roomId })
      .forUpdate()
      .first('layout_version');
    if (room.layout_version > 0) return;
    await trx('seats')
      .insert(
        seats.map((seat, index) => ({
          ...seat,
          id: `00000000-0000-4000-8000-0000000006${String(index + 1).padStart(2, '0')}`,
          room_id: roomId,
        })),
      )
      .onConflict('id')
      .ignore();
  });
};
