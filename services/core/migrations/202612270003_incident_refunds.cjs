exports.up = async (knex) => {
  await knex.schema.alterTable('showtimes', (t) => {
    t.text('cancellation_reason');
    t.text('cancelled_by');
    t.text('cancellation_actor_role');
    t.timestamp('cancelled_at', { useTz: true });
  });
  await knex.schema.createTable('core_refund_jobs', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('booking_id')
      .notNullable()
      .references('id')
      .inTable('bookings')
      .onDelete('CASCADE');
    t.text('payment_transaction_id').notNullable().unique();
    t.text('reason').notNullable();
    t.integer('amount_vnd').notNullable();
    t.text('status').notNullable().defaultTo('pending');
    t.integer('attempt_count').notNullable().defaultTo(0);
    t.timestamp('next_attempt_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.timestamp('locked_until', { useTz: true });
    t.uuid('lease_token');
    t.text('last_error_code');
    t.timestamps(true, true);
    t.index(['status', 'next_attempt_at']);
    t.index('booking_id');
    t.check(
      "reason IN ('booking_cancelled', 'showtime_cancelled', 'booking_expired', 'amount_mismatch')",
    );
    t.check("status IN ('pending', 'processing', 'done', 'failed')");
    t.check('amount_vnd > 0 AND attempt_count >= 0');
  });
};
exports.down = async (knex) => {
  await knex.schema.dropTable('core_refund_jobs');
  await knex.schema.alterTable('showtimes', (t) => {
    t.dropColumns(
      'cancellation_reason',
      'cancelled_by',
      'cancellation_actor_role',
      'cancelled_at',
    );
  });
};
