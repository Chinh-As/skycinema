exports.up = async function (knex) {
  await knex.raw(
    'CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public',
  );

  await knex.schema.createTable('showtimes', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('room_id')
      .notNullable()
      .references('rooms.id')
      .onDelete('RESTRICT');
    table
      .uuid('movie_id')
      .notNullable()
      .references('movies.id')
      .onDelete('RESTRICT');
    table.timestamp('starts_at', { useTz: true }).notNullable();
    table.timestamp('ends_at', { useTz: true }).notNullable();
    table.string('format', 8).notNullable();
    table.string('status', 16).notNullable().defaultTo('draft');
    table.integer('capacity_at_sale').nullable();
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table
      .timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table.index(['movie_id', 'starts_at']);
    table.index(['room_id', 'starts_at']);
    table.index(['starts_at']);
    table.check('ends_at > starts_at', [], 'showtimes_time_range');
    table.check("format IN ('2D', '3D', 'IMAX')", [], 'showtimes_format');
    table.check(
      "(status = 'draft' AND capacity_at_sale IS NULL) OR " +
        "(status IN ('on_sale', 'started', 'completed') AND capacity_at_sale > 0 AND capacity_at_sale IS NOT NULL) OR " +
        "(status = 'cancelled' AND (capacity_at_sale IS NULL OR capacity_at_sale > 0))",
      [],
      'showtimes_status_capacity',
    );
  });

  await knex.raw(`
    ALTER TABLE showtimes ADD CONSTRAINT showtimes_room_schedule
      EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
      WHERE (status <> 'cancelled');

    CREATE FUNCTION capture_showtime_capacity_at_sale()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      IF TG_OP = 'UPDATE' THEN
        IF OLD.capacity_at_sale IS NOT NULL THEN
          IF ROW(NEW.id, NEW.room_id, NEW.movie_id, NEW.starts_at, NEW.ends_at, NEW.format, NEW.capacity_at_sale)
            IS DISTINCT FROM
             ROW(OLD.id, OLD.room_id, OLD.movie_id, OLD.starts_at, OLD.ends_at, OLD.format, OLD.capacity_at_sale)
          THEN
            RAISE EXCEPTION 'Opened showtime identity and capacity are fixed'
              USING ERRCODE = '23514', CONSTRAINT = 'showtimes_frozen_at_sale';
          END IF;
          RETURN NEW;
        END IF;
      END IF;

      NEW.capacity_at_sale := NULL;
      IF NEW.status = 'on_sale' THEN
        PERFORM 1
          FROM rooms AS r
          JOIN cinemas AS c ON c.id = r.cinema_id
          WHERE r.id = NEW.room_id AND r.is_active AND c.is_active
          FOR SHARE OF r, c;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Opening sales requires an active room and cinema'
            USING ERRCODE = '23514', CONSTRAINT = 'showtimes_active_room';
        END IF;

        SELECT COALESCE(SUM(CASE WHEN seat_type = 'couple' THEN 2 ELSE 1 END), 0)
          INTO NEW.capacity_at_sale
          FROM seats WHERE room_id = NEW.room_id;
      END IF;

      RETURN NEW;
    END;
    $$;

    CREATE TRIGGER showtimes_capture_capacity
    BEFORE INSERT OR UPDATE ON showtimes
    FOR EACH ROW EXECUTE FUNCTION capture_showtime_capacity_at_sale();

    CREATE VIEW cinema_report_showtimes AS
    SELECT s.id AS showtime_id, s.movie_id, m.title AS movie_title,
           c.id AS cinema_id, c.code AS cinema_code, c.name AS cinema_name,
           r.id AS room_id, r.code AS room_code, r.name AS room_name,
           s.starts_at, s.ends_at, s.format, s.status, s.capacity_at_sale
      FROM showtimes AS s
      JOIN rooms AS r ON r.id = s.room_id
      JOIN cinemas AS c ON c.id = r.cinema_id
      JOIN movies AS m ON m.id = s.movie_id;
  `);
};

exports.down = async function (knex) {
  await knex.raw('DROP VIEW cinema_report_showtimes');
  await knex.schema.dropTable('showtimes');
  await knex.raw('DROP FUNCTION capture_showtime_capacity_at_sale()');
};
