const roomId = '00000000-0000-4000-8000-000000000501';
const firstMovieId = '00000000-0000-4000-8000-000000000301';
const secondMovieId = '00000000-0000-4000-8000-000000000302';

const showtimes = [
  {
    id: '00000000-0000-4000-8000-000000000701',
    movieId: firstMovieId,
    startsAt: '2026-12-05T14:00:00+07:00',
    format: '2D',
  },
  {
    id: '00000000-0000-4000-8000-000000000702',
    movieId: secondMovieId,
    startsAt: '2026-12-05T19:00:00+07:00',
    format: '2D',
  },
  {
    id: '00000000-0000-4000-8000-000000000703',
    movieId: firstMovieId,
    startsAt: '2026-12-06T14:00:00+07:00',
    format: '3D',
  },
];

exports.seed = async function (knex) {
  await knex.transaction(async (trx) => {
    const existingIds = new Set(
      await trx('showtimes')
        .whereIn(
          'id',
          showtimes.map((showtime) => showtime.id),
        )
        .pluck('id'),
    );
    const missing = showtimes.filter(
      (showtime) => !existingIds.has(showtime.id),
    );
    if (missing.length === 0) return;
    const room = await trx('rooms as r')
      .join('cinemas as c', 'r.cinema_id', 'c.id')
      .where({ 'r.id': roomId, 'r.is_active': true, 'c.is_active': true })
      .forUpdate('r')
      .first('r.id');
    if (
      !room ||
      !(await trx('seats')
        .where({ room_id: roomId, is_available: true })
        .first('id'))
    )
      return;

    const movies = await trx('movies')
      .whereIn(
        'id',
        missing.map((showtime) => showtime.movieId),
      )
      .select('id', 'duration_minutes');
    const durationByMovie = new Map(
      movies.map((movie) => [movie.id, movie.duration_minutes]),
    );
    const inserted = await trx('showtimes')
      .insert(
        missing.map((showtime) => {
          const duration = durationByMovie.get(showtime.movieId);
          if (duration === undefined)
            throw new Error('Run the movie demo seed before seeding showtimes');

          const startsAt = new Date(showtime.startsAt);
          return {
            id: showtime.id,
            room_id: roomId,
            movie_id: showtime.movieId,
            starts_at: startsAt,
            ends_at: new Date(startsAt.getTime() + duration * 60_000),
            format: showtime.format,
            status: 'on_sale',
          };
        }),
      )
      .onConflict('id')
      .ignore()
      .returning('id');

    if (inserted.length > 0) {
      await trx('showtimes')
        .whereIn(
          'id',
          inserted.map((showtime) => showtime.id),
        )
        .update({ status: 'completed', updated_at: trx.fn.now() });
    }
  });
};
