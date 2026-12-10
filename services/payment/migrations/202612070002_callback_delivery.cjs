exports.up = async function (knex) {
  await knex.schema.alterTable('payment_webhook_events', (t) => {
    t.text('raw_body');
    t.uuid('lease_token');
    t.integer('max_attempts').notNullable().defaultTo(5);
    t.jsonb('ack_payload');
    t.boolean('requires_refund').notNullable().defaultTo(false);
    t.uuid('request_id');
  });
  await knex.raw(
    'UPDATE payment_webhook_events SET raw_body=payload::text WHERE raw_body IS NULL',
  );
  await knex.raw(
    `ALTER TABLE payment_webhook_events ALTER COLUMN raw_body SET NOT NULL,ADD CONSTRAINT callback_raw_payload CHECK(raw_body::jsonb=payload),ADD CONSTRAINT callback_max_attempts CHECK(max_attempts BETWEEN 1 AND 5 AND attempt_count<=max_attempts)`,
  );
  await knex.schema.createTable('payment_webhook_attempts', (t) => {
    t.uuid('id').primary();
    t.uuid('event_id')
      .notNullable()
      .references('id')
      .inTable('payment_webhook_events')
      .onDelete('RESTRICT');
    t.uuid('lease_token').notNullable();
    t.integer('attempt_no').notNullable();
    t.string('status', 20).notNullable().defaultTo('sending');
    t.smallint('http_status');
    t.string('error_code', 64);
    t.timestamp('started_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.timestamp('finished_at', { useTz: true });
    t.unique(['event_id', 'attempt_no']);
  });
  await knex.raw(
    `ALTER TABLE payment_webhook_attempts ADD CONSTRAINT callback_attempt_status CHECK(status IN ('sending','delivered','retry_wait','dead','lease_expired')),ADD CONSTRAINT callback_attempt_positive CHECK(attempt_no>0),ADD CONSTRAINT callback_attempt_end CHECK((status='sending')=(finished_at IS NULL)),ADD CONSTRAINT callback_attempt_http CHECK(http_status IS NULL OR http_status BETWEEN 100 AND 599),ADD CONSTRAINT callback_attempt_time CHECK(finished_at IS NULL OR finished_at>=started_at)`,
  );
};
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('payment_webhook_attempts');
  await knex.raw(
    'ALTER TABLE payment_webhook_events DROP CONSTRAINT callback_raw_payload, DROP CONSTRAINT callback_max_attempts',
  );
  await knex.schema.alterTable('payment_webhook_events', (t) => {
    for (const c of [
      'raw_body',
      'lease_token',
      'max_attempts',
      'ack_payload',
      'requires_refund',
      'request_id',
    ])
      t.dropColumn(c);
  });
};
