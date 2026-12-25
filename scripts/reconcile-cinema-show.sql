-- psql -v ON_ERROR_STOP=1 -v showtime_id=<uuid> -f scripts/reconcile-cinema-show.sql
-- Aggregate each child separately so a pair of tickets never doubles a combo or a seat price.
WITH screening AS (
  SELECT showtime_id, cinema_code, room_code, movie_title, starts_at, status, capacity_at_sale
  FROM cinema_report_showtimes
  WHERE showtime_id = :'showtime_id'::uuid
), orders AS (
  SELECT b.id, b.seats_subtotal_vnd, b.combos_subtotal_vnd, b.total_vnd
  FROM bookings b JOIN screening s ON b.showtime_id = s.showtime_id::text
  WHERE b.status = 'confirmed'
), admissions AS (
  SELECT sum(bs.seat_count) AS places, sum(bs.unit_price_vnd) AS seats_vnd
  FROM booking_seats bs JOIN orders o ON o.id = bs.booking_id
), extras AS (
  SELECT sum(bc.line_total_vnd) AS combos_vnd
  FROM booking_combos bc JOIN orders o ON o.id = bc.booking_id
), issued AS (
  SELECT count(*) AS tickets
  FROM tickets t JOIN orders o ON o.id = t.booking_id
), totals AS (
  SELECT count(*) AS bookings, coalesce(sum(seats_subtotal_vnd), 0) AS seats_vnd,
         coalesce(sum(combos_subtotal_vnd), 0) AS combos_vnd, coalesce(sum(total_vnd), 0) AS total_vnd
  FROM orders
)
SELECT s.showtime_id, s.cinema_code, s.room_code, s.movie_title,
       s.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh' AS local_start, s.status, s.capacity_at_sale,
       o.bookings, coalesce(a.places, 0) AS sold_places, i.tickets,
       o.seats_vnd, o.combos_vnd, o.total_vnd,
       round(100.0 * coalesce(a.places, 0) / nullif(s.capacity_at_sale, 0), 2) AS occupancy_pct,
       coalesce(a.places, 0) = i.tickets
         AND i.tickets <= s.capacity_at_sale
         AND coalesce(a.seats_vnd, 0) = o.seats_vnd
         AND coalesce(e.combos_vnd, 0) = o.combos_vnd
         AND o.seats_vnd + o.combos_vnd = o.total_vnd AS reconciled
FROM screening s CROSS JOIN admissions a CROSS JOIN extras e CROSS JOIN issued i CROSS JOIN totals o;
