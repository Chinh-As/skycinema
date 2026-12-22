/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  await knex.raw(`
    ALTER TABLE tickets DROP CONSTRAINT IF EXISTS tickets_booking_id_key;
    ALTER TABLE tickets ADD COLUMN booking_seat_id UUID NULL
      REFERENCES booking_seats(id) ON DELETE RESTRICT;

    WITH ordered_seats AS (
      SELECT id, booking_id, seat_count,
        row_number() OVER (PARTITION BY booking_id ORDER BY seat_code, id) AS seat_order
      FROM booking_seats
    )
    UPDATE tickets t SET booking_seat_id = s.id
    FROM ordered_seats s
    WHERE t.booking_id = s.booking_id AND s.seat_order = 1;

    WITH existing_counts AS (
      SELECT booking_id, count(*)::integer AS ticket_count FROM tickets GROUP BY booking_id
    ), bookings_with_tickets AS (
      SELECT DISTINCT booking_id FROM tickets
    ), admissions AS (
      SELECT b.id AS booking_id, b.booking_code, s.id AS booking_seat_id,
        b.status AS booking_status,
        b.cancelled_at,
        row_number() OVER (PARTITION BY b.id ORDER BY s.seat_code, s.id, admission.n) AS admission_order
      FROM bookings b
      JOIN booking_seats s ON s.booking_id = b.id
      CROSS JOIN LATERAL generate_series(1, s.seat_count) admission(n)
      WHERE b.status = 'confirmed'
        OR (b.status = 'cancelled' AND EXISTS (
          SELECT 1 FROM bookings_with_tickets existing WHERE existing.booking_id = b.id
        ))
    ), missing AS (
      SELECT a.*, gen_random_uuid() AS new_id
      FROM admissions a
      LEFT JOIN existing_counts c ON c.booking_id = a.booking_id
      WHERE a.admission_order > coalesce(c.ticket_count, 0)
    )
    INSERT INTO tickets (booking_id, booking_seat_id, ticket_code, qr_payload, status, issued_at, voided_at)
    SELECT booking_id, booking_seat_id,
      'SKC-' || upper(replace(new_id::text, '-', '')),
      jsonb_build_object('v', 1, 'ticketCode', 'SKC-' || upper(replace(new_id::text, '-', '')), 'bookingCode', booking_code)::text,
      CASE WHEN booking_status = 'cancelled' THEN 'voided' ELSE 'valid' END,
      clock_timestamp(),
      CASE WHEN booking_status = 'cancelled' THEN cancelled_at ELSE NULL END
    FROM missing;

    ALTER TABLE tickets ALTER COLUMN booking_seat_id SET NOT NULL;

    CREATE INDEX idx_tickets_booking_seat_id ON tickets (booking_seat_id);
    CREATE INDEX idx_tickets_booking_id ON tickets (booking_id);
  `);
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  const result = await knex.raw(
    `SELECT booking_id FROM tickets GROUP BY booking_id HAVING count(*) > 1 LIMIT 1`,
  );
  if (result.rows.length)
    throw new Error(
      'Cannot roll back per-admission tickets while a booking has multiple tickets.',
    );
  await knex.raw(`
    DROP INDEX idx_tickets_booking_id;
    DROP INDEX idx_tickets_booking_seat_id;
    ALTER TABLE tickets DROP COLUMN booking_seat_id;
    ALTER TABLE tickets ADD CONSTRAINT tickets_booking_id_key UNIQUE (booking_id);
  `);
};
