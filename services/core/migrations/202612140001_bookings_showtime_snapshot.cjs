exports.up = async function (knex) {
  await knex.raw(`
    ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS showtime_snapshot JSONB NULL;
  `);

  await knex.raw(`
    DO $$
    BEGIN
      IF to_regclass('public.showtimes') IS NOT NULL
         AND to_regclass('public.rooms') IS NOT NULL
         AND to_regclass('public.cinemas') IS NOT NULL
         AND to_regclass('public.movies') IS NOT NULL THEN
        UPDATE bookings b
        SET showtime_snapshot = jsonb_build_object(
          'showtimeId', s.id::text,
          'movieId', m.id::text,
          'movieTitle', m.title,
          'ageRating', m.age_rating,
          'formatLabel', s.format,
          'cinemaId', c.id::text,
          'cinemaName', c.name,
          'roomName', r.name,
          'startsAtIso', to_char(s.starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        )
        FROM showtimes s
        JOIN rooms r ON s.room_id = r.id
        JOIN cinemas c ON r.cinema_id = c.id
        JOIN movies m ON s.movie_id = m.id
        WHERE b.showtime_snapshot IS NULL
          AND b.showtime_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
          AND s.id = b.showtime_id::uuid;
      END IF;
    END $$;
  `);
};

exports.down = async function (knex) {
  await knex.raw(`
    ALTER TABLE bookings
    DROP COLUMN IF EXISTS showtime_snapshot;
  `);
};
