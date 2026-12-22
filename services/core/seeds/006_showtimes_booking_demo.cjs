const showtimeId = '00000000-0000-4000-8000-000000000704';
const movieId = '00000000-0000-4000-8000-000000000301';
const roomId = '00000000-0000-4000-8000-000000000501';
const weekMs = 7 * 24 * 60 * 60_000;
const halfHourMs = 30 * 60_000;
const priceRules = [
  { seat_type: 'standard', price_vnd: 75_000 },
  { seat_type: 'vip', price_vnd: 95_000 },
  { seat_type: 'couple', price_vnd: 210_000 },
];

exports.seed = async function (knex) {
  await knex.transaction(async (trx) => {
    const room = await trx('rooms as r')
      .join('cinemas as c', 'r.cinema_id', 'c.id')
      .where({ 'r.id': roomId, 'r.is_active': true, 'c.is_active': true })
      .forUpdate('r')
      .first('r.id');
    if (!room || (await trx('showtimes').where({ id: showtimeId }).first('id')))
      return;

    const movie = await trx('movies')
      .where({ id: movieId, status: 'active' })
      .first(
        'duration_minutes',
        trx.raw("to_char(release_date, 'YYYY-MM-DD') as release_day"),
      );
    const seat = await trx('seats')
      .where({ room_id: roomId, is_available: true })
      .first('id');
    if (!movie || !seat) return;

    const previous = await trx('showtimes')
      .where({ room_id: roomId })
      .whereNot('status', 'cancelled')
      .orderBy('ends_at', 'desc')
      .first('ends_at');
    const startsAt = new Date(
      Math.max(
        Date.now() + weekMs,
        Date.parse(movie.release_day + 'T00:00:00+07:00'),
        (previous?.ends_at.getTime() ?? 0) + halfHourMs,
      ),
    );

    const [inserted] = await trx('showtimes')
      .insert({
        id: showtimeId,
        room_id: roomId,
        movie_id: movieId,
        format: '2D',
        status: 'on_sale',
        starts_at: startsAt,
        ends_at: new Date(startsAt.getTime() + movie.duration_minutes * 60_000),
      })
      .onConflict('id')
      .ignore()
      .returning('id');
    if (!inserted) return;

    await trx('price_rules').insert(
      priceRules.map((rule) => ({ ...rule, showtime_id: inserted.id })),
    );
  });
};
