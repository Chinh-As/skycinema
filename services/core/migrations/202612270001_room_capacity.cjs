// Preserve the original capacity at opening, even when a future show is resized.
function reportView(capacity) {
  return `CREATE OR REPLACE VIEW cinema_report_showtimes AS
    SELECT s.id AS showtime_id, s.movie_id, m.title AS movie_title,
           c.id AS cinema_id, c.code AS cinema_code, c.name AS cinema_name,
           r.id AS room_id, r.code AS room_code, r.name AS room_name,
           s.starts_at, s.ends_at, s.format, s.status, ${capacity} AS capacity_at_sale
      FROM showtimes AS s
      JOIN rooms AS r ON r.id = s.room_id
      JOIN cinemas AS c ON c.id = r.cinema_id
      JOIN movies AS m ON m.id = s.movie_id`;
}
exports.up = async (knex) => {
  await knex.raw(
    'ALTER TABLE showtimes ADD COLUMN adjusted_capacity integer CHECK (adjusted_capacity > 0)',
  );
  await knex.raw(
    reportView('coalesce(s.adjusted_capacity,s.capacity_at_sale)'),
  );
};
exports.down = async (knex) => {
  await knex.raw(reportView('s.capacity_at_sale'));
  await knex.raw('ALTER TABLE showtimes DROP COLUMN adjusted_capacity');
};
