// Preserve the original trigger's identity and snapshot guards in both directions.
function capacityFunction(onlySellable) {
  return `
    CREATE OR REPLACE FUNCTION capture_showtime_capacity_at_sale()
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
          FROM seats WHERE room_id = NEW.room_id ${onlySellable ? 'AND is_available' : ''};
      END IF;

      RETURN NEW;
    END;
    $$;
  `;
}

exports.up = async function (knex) {
  await knex.schema.alterTable('seats', (t) =>
    t.boolean('is_available').notNullable().defaultTo(true),
  );
  await knex.raw(capacityFunction(true));
};

exports.down = async function (knex) {
  await knex.raw(capacityFunction(false));
  await knex.schema.alterTable('seats', (t) => t.dropColumn('is_available'));
};
