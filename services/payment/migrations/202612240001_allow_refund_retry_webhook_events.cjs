exports.up = async function (knex) {
  await knex.raw(`
    ALTER TABLE payment_webhook_events
      DROP CONSTRAINT IF EXISTS payment_webhook_events_payment_id_event_type_unique
  `);
  await knex.raw(`
    CREATE UNIQUE INDEX payment_webhook_events_non_refund_unique
      ON payment_webhook_events (payment_id, event_type)
      WHERE event_type <> 'payment.refunded'
  `);
  await knex.raw(`
    CREATE UNIQUE INDEX payment_webhook_events_refund_succeeded_unique
      ON payment_webhook_events (refund_id)
      WHERE event_type = 'payment.refunded' AND (payload->>'status') = 'succeeded'
  `);
  await knex.raw(`
    CREATE INDEX payment_webhook_events_refund_created_idx
      ON payment_webhook_events (refund_id, created_at)
      WHERE refund_id IS NOT NULL
  `);
};

exports.down = async function (knex) {
  await knex.raw(
    'DROP INDEX IF EXISTS payment_webhook_events_refund_created_idx',
  );
  await knex.raw(
    'DROP INDEX IF EXISTS payment_webhook_events_refund_succeeded_unique',
  );
  await knex.raw(
    'DROP INDEX IF EXISTS payment_webhook_events_non_refund_unique',
  );
  await knex.raw(`
    ALTER TABLE payment_webhook_events
      ADD CONSTRAINT payment_webhook_events_payment_id_event_type_unique
      UNIQUE (payment_id, event_type)
  `);
};
