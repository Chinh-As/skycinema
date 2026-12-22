/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE booking_refund_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      refund_id UUID NOT NULL,
      payment_event_id UUID NOT NULL UNIQUE,
      status VARCHAR(16) NOT NULL CHECK (status IN ('succeeded', 'failed')),
      amount_vnd INTEGER NOT NULL CHECK (amount_vnd > 0),
      confirmed_at TIMESTAMPTZ NOT NULL,
      received_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
    );

    CREATE INDEX idx_booking_refund_events_booking_received
      ON booking_refund_events (booking_id, received_at DESC);
    CREATE INDEX idx_booking_refund_events_refund_id
      ON booking_refund_events (refund_id);
  `);
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('booking_refund_events');
};
