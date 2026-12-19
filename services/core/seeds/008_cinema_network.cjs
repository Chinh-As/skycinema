// Stable IDs let repeated seeds add upcoming days without moving booked screenings.
const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const venues = [
  {
    id: uuid(402),
    code: 'SKY-DN',
    name: 'SkyCinema Hải Châu',
    address: 'Hải Châu, Đà Nẵng',
  },
  {
    id: uuid(403),
    code: 'SKY-HN',
    name: 'SkyCinema Cầu Giấy',
    address: 'Cầu Giấy, Hà Nội',
  },
];
function layout(room_id) {
  const seats = [];
  for (const row_label of ['A', 'B', 'C', 'D', 'E', 'F']) {
    const pair = row_label === 'F';
    const size = pair ? 4 : 8;
    for (let n = 1; n <= size; n++) {
      seats.push({
        room_id,
        row_label,
        column_number: n + (n > size / 2 ? 1 : 0),
        seat_type: pair ? 'couple' : row_label >= 'D' ? 'vip' : 'standard',
        code: pair ? 'F' + (2 * n - 1) + '-F' + 2 * n : row_label + n,
      });
    }
  }
  return seats;
}

exports.seed = async function (knex) {
  const localNow = Date.now() + 7 * 3600000;
  await knex.transaction(async (trx) => {
    await trx('cinemas').insert(venues).onConflict().ignore();
    const films = await trx('movies')
      .whereIn('id', [uuid(301), uuid(302), uuid(303)])
      .where({ status: 'active' })
      .orderBy('id');
    for (const [i, venue] of venues.entries()) {
      if (
        !(await trx('cinemas').where({ id: venue.id, is_active: true }).first())
      )
        continue;
      await trx('combos')
        .insert([
          {
            cinema_id: venue.id,
            code: 'SOLO',
            name: 'Combo một người',
            description: '1 bắp và 1 nước',
            price_vnd: 60000 + i * 5000,
          },
          {
            cinema_id: venue.id,
            code: 'DUO',
            name: 'Combo hai người',
            description: '1 bắp lớn và 2 nước',
            price_vnd: 90000 + i * 5000,
          },
        ])
        .onConflict()
        .ignore();
      for (const j of [0, 1]) {
        const number = 502 + 2 * i + j;
        const room_id = uuid(number);
        const inserted = await trx('rooms')
          .insert({
            id: room_id,
            cinema_id: venue.id,
            code: 'ROOM-0' + (j + 1),
            name: 'Phòng 0' + (j + 1),
          })
          .onConflict()
          .ignore()
          .returning('id');
        if (inserted.length) await trx('seats').insert(layout(room_id));
        const room = await trx('rooms')
          .where({ id: room_id, cinema_id: venue.id, is_active: true })
          .forUpdate()
          .first();
        if (
          !room ||
          !films.length ||
          !(await trx('seats').where({ room_id }).first())
        )
          continue;
        for (const day of [1, 2, 3]) {
          const date = new Date(localNow + day * 86400000)
            .toISOString()
            .slice(0, 10);
          for (const [slot, hour] of ['10:00', '19:30'].entries()) {
            const key = date.replaceAll('-', '') + number + slot;
            const id = uuid(key);
            const index = Number(date.slice(-2)) + i + j + slot;
            const movie = films[index % films.length];
            const starts_at = new Date(date + 'T' + hour + ':00+07:00');
            const format = ['2D', '3D', 'IMAX'][(index + j) % 3];
            const [created] = await trx('showtimes')
              .insert({
                id,
                room_id,
                movie_id: movie.id,
                format,
                status: 'on_sale',
                starts_at,
                ends_at: new Date(
                  starts_at.getTime() + movie.duration_minutes * 60000,
                ),
              })
              .onConflict()
              .ignore()
              .returning('id');
            if (!created) continue;
            const standard =
              70000 +
              slot * 10000 +
              (format === 'IMAX' ? 30000 : format === '3D' ? 15000 : 0);
            await trx('price_rules').insert(
              Object.entries({
                standard,
                vip: standard + 20000,
                couple: 2 * standard + 30000,
              }).map(([seat_type, price_vnd]) => ({
                showtime_id: id,
                seat_type,
                price_vnd,
              })),
            );
          }
        }
      }
    }
  });
};
