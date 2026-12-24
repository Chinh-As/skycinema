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
    WITH ranked AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          PARTITION BY payment_id, event_type
          ORDER BY created_at DESC, id DESC
        ) AS rn
      FROM payment_webhook_events
    ),
    duplicates AS (
      SELECT id FROM ranked WHERE rn > 1
    )
    DELETE FROM payment_webhook_attempts
    WHERE event_id IN (SELECT id FROM duplicates)
  `);
  await knex.raw(`
    WITH ranked AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          PARTITION BY payment_id, event_type
          ORDER BY created_at DESC, id DESC
        ) AS rn
      FROM payment_webhook_events
    )
    DELETE FROM payment_webhook_events
    WHERE id IN (SELECT id FROM ranked WHERE rn > 1)
  `);
  await knex.raw(`
    ALTER TABLE payment_webhook_events
      ADD CONSTRAINT payment_webhook_events_payment_id_event_type_unique
      UNIQUE (payment_id, event_type)
  `);
};
