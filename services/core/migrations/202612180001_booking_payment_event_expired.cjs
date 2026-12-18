exports.up = async function (knex) {
  await knex.raw(`
    ALTER TABLE booking_payment_events
      DROP CONSTRAINT IF EXISTS booking_payment_events_callback_status_check;

    ALTER TABLE booking_payment_events
      ADD CONSTRAINT booking_payment_events_callback_status_check
      CHECK (callback_status IN ('succeeded', 'failed', 'expired'));
  `);
};

exports.down = async function (knex) {
  await knex.raw(`
    ALTER TABLE booking_payment_events
      DROP CONSTRAINT IF EXISTS booking_payment_events_callback_status_check;

    ALTER TABLE booking_payment_events
      ADD CONSTRAINT booking_payment_events_callback_status_check
      CHECK (callback_status IN ('succeeded', 'failed'));
  `);
};
