exports.up = async function (knex) {
  await knex.schema.createTable('payment_transactions', (t) => {
    t.uuid('id').primary();
    t.string('booking_ref', 64).notNullable();
    t.string('caller_service', 32).notNullable();
    t.string('idempotency_key', 128).notNullable();
    t.specificType('request_hash', 'char(64)').notNullable();
    t.integer('amount_vnd').notNullable();
    t.specificType('currency', 'char(3)').notNullable().defaultTo('VND');
    t.string('description', 200).notNullable();
    t.string('status', 16).notNullable().defaultTo('pending');
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.timestamp('completed_at', { useTz: true });
    t.string('failure_code', 64);
    t.timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.unique(['caller_service', 'idempotency_key']);
    t.index(['booking_ref', 'created_at']);
  });
  await knex.raw(
    `ALTER TABLE payment_transactions ADD CONSTRAINT payment_amount_positive CHECK(amount_vnd>0),ADD CONSTRAINT payment_currency_vnd CHECK(currency='VND'),ADD CONSTRAINT payment_status_valid CHECK(status IN ('pending','succeeded','failed','expired')),ADD CONSTRAINT payment_expiry_order CHECK(expires_at>created_at),ADD CONSTRAINT payment_completion CHECK((status='pending')=(completed_at IS NULL))`,
  );
  await knex.raw(
    "CREATE INDEX payment_pending_expiry ON payment_transactions(expires_at) WHERE status='pending'",
  );
  // Prepared tables for future callback/refund work; no worker or refund API is enabled yet.
  await knex.schema.createTable('payment_refunds', (t) => {
    t.uuid('id').primary();
    t.uuid('payment_id')
      .notNullable()
      .unique()
      .references('id')
      .inTable('payment_transactions')
      .onDelete('RESTRICT');
    t.string('caller_service', 32).notNullable();
    t.string('idempotency_key', 128).notNullable();
    t.specificType('request_hash', 'char(64)').notNullable();
    t.integer('amount_vnd').notNullable();
    t.string('reason', 32).notNullable();
    t.string('status', 16).notNullable().defaultTo('pending');
    t.string('failure_code', 64);
    t.timestamp('completed_at', { useTz: true });
    t.timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.unique(['caller_service', 'idempotency_key']);
    t.index(['status', 'created_at']);
  });
  await knex.raw(
    `ALTER TABLE payment_refunds ADD CONSTRAINT refund_amount_positive CHECK(amount_vnd>0),ADD CONSTRAINT refund_status_valid CHECK(status IN ('pending','succeeded','failed')),ADD CONSTRAINT refund_reason_valid CHECK(reason IN ('booking_cancelled','booking_expired','showtime_cancelled','amount_mismatch')),ADD CONSTRAINT refund_completion CHECK((status='pending')=(completed_at IS NULL))`,
  );
  await knex.schema.createTable('payment_webhook_events', (t) => {
    t.uuid('id').primary();
    t.uuid('payment_id')
      .notNullable()
      .references('id')
      .inTable('payment_transactions')
      .onDelete('RESTRICT');
    t.uuid('refund_id')
      .references('id')
      .inTable('payment_refunds')
      .onDelete('RESTRICT');
    t.string('event_type', 40).notNullable();
    t.jsonb('payload').notNullable();
    t.string('delivery_status', 16).notNullable().defaultTo('pending');
    t.integer('attempt_count').notNullable().defaultTo(0);
    t.timestamp('next_attempt_at', { useTz: true }).defaultTo(knex.fn.now());
    t.timestamp('locked_until', { useTz: true });
    t.timestamp('last_attempt_at', { useTz: true });
    t.smallint('last_http_status');
    t.string('last_error_code', 64);
    t.timestamp('delivered_at', { useTz: true });
    t.timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.unique(['payment_id', 'event_type']);
    t.index(['delivery_status', 'next_attempt_at']);
  });
  await knex.raw(
    `ALTER TABLE payment_webhook_events ADD CONSTRAINT webhook_event_type CHECK(event_type IN ('payment.succeeded','payment.failed','payment.expired','payment.cancelled','payment.refunded')),ADD CONSTRAINT webhook_delivery_status CHECK(delivery_status IN ('pending','sending','retry_wait','delivered','dead')),ADD CONSTRAINT webhook_attempt_count CHECK(attempt_count>=0),ADD CONSTRAINT webhook_refund_link CHECK((event_type='payment.refunded')=(refund_id IS NOT NULL)),ADD CONSTRAINT webhook_payload_object CHECK(jsonb_typeof(payload)='object'),ADD CONSTRAINT webhook_delivery_time CHECK((delivery_status='delivered')=(delivered_at IS NOT NULL)),ADD CONSTRAINT webhook_http_status CHECK(last_http_status IS NULL OR last_http_status BETWEEN 100 AND 599)`,
  );
  await knex.raw(
    "CREATE INDEX payment_webhook_sending_lease ON payment_webhook_events(locked_until) WHERE delivery_status='sending'",
  );
};
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('payment_webhook_events');
  await knex.schema.dropTableIfExists('payment_refunds');
  await knex.schema.dropTableIfExists('payment_transactions');
};
