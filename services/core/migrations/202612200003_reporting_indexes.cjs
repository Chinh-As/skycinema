exports.up = async function (knex) {
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_bookings_reporting_confirmed
      ON bookings (status, confirmed_at, showtime_id)
      WHERE status = 'confirmed';
  `);
};

exports.down = async function (knex) {
  await knex.raw(`
    DROP INDEX IF EXISTS idx_bookings_reporting_confirmed;
  `);
};
