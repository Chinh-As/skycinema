const demoId = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const cinemaId = demoId(401);
const roomId = demoId(506);
const movieId = demoId(301);
const prices = { standard: 75_000, vip: 95_000, couple: 190_000 };

exports.seed = async function (knex) {
  await knex.transaction(async (trx) => {
    const cinema = await trx('cinemas')
      .where({ id: cinemaId, code: 'DEMO-CINEMA', is_active: true })
      .first('id');
    const tomorrow = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(Date.now() + 86_400_000);
    const movie = await trx('movies')
      .where({ id: movieId, status: 'active' })
      .where('release_date', '<=', tomorrow)
      .first('duration_minutes');
    if (!cinema || !movie) return;

    // Existing cinema prices and physical seats belong to the operator.
    await trx('cinema_default_prices')
      .insert({ cinema_id: cinemaId, ...prices })
      .onConflict('cinema_id')
      .ignore();
    const defaults = await trx('cinema_default_prices')
      .where({ cinema_id: cinemaId })
      .first('standard', 'vip', 'couple');
    const [created] = await trx('rooms')
      .insert({
        id: roomId,
        cinema_id: cinemaId,
        code: 'OPS-01',
        name: 'Phòng vận hành',
      })
      .onConflict('id')
      .ignore()
      .returning('id');
    if (!created) {
      const existing = await trx('rooms')
        .where({ id: roomId, cinema_id: cinemaId, code: 'OPS-01' })
        .forUpdate()
        .first('id', 'is_active');
      if (!existing) throw new Error('Room seed conflict for OPS-01 (506)');
      if (
        !existing.is_active ||
        !(await trx('seats')
          .where({ room_id: roomId, is_available: true })
          .first('id'))
      )
        return;
    } else {
      const layout = [
        ['A', 'standard', ['A1', 'A2', 'A3']],
        ['B', 'vip', ['B1', 'B2', 'B3']],
        ['C', 'couple', ['C1-C2', 'C3-C4']],
      ];
      const seats = layout.flatMap(([row, type, codes]) =>
        codes.map((code, i) => ({
          code,
          room_id: roomId,
          row_label: row,
          column_number: i + 1,
          seat_type: type,
          is_available: code !== 'A2',
        })),
      );
      await trx('seats').insert(
        seats.map((seat, i) => ({ ...seat, id: demoId(621 + i) })),
      );
    }
    for (const [id, hour, status] of [
      [705, '19', 'on_sale'],
      [706, '10', 'draft'],
    ]) {
      const startsAt = new Date(`${tomorrow}T${hour}:00:00+07:00`);
      const endsAt = new Date(
        startsAt.getTime() + movie.duration_minutes * 60_000,
      );
      // Keep the initial demo IDs. Later days get their own stable IDs.
      const showtimeId = created
        ? demoId(id)
        : demoId('9' + tomorrow.replaceAll('-', '') + hour);
      const conflict = await trx('showtimes')
        .where({ room_id: roomId })
        .where('starts_at', '<', endsAt)
        .where('ends_at', '>', startsAt)
        .first('id');
      if (conflict) continue;
      const [inserted] = await trx('showtimes')
        .insert({
          id: showtimeId,
          movie_id: movieId,
          room_id: roomId,
          format: '2D',
          status,
          starts_at: startsAt,
          ends_at: endsAt,
        })
        .onConflict('id')
        .ignore()
        .returning('id');
      if (!inserted) continue;
      await trx('price_rules').insert(
        Object.entries(defaults).map(([seatType, price]) => ({
          showtime_id: showtimeId,
          seat_type: seatType,
          price_vnd: price,
        })),
      );
    }
  });
};
