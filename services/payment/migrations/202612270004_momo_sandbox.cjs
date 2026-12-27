exports.up = async function (knex) {
  await knex.schema.alterTable('payment_transactions', (t) => {
    t.string('gateway', 24).notNullable().defaultTo('simulator');
    t.text('gateway_checkout_url');
    t.string('gateway_transaction_id', 32);
  });
  for (const table of ['payment_transactions', 'payment_refunds']) {
    await knex.schema.alterTable(table, (t) => {
      t.string('gateway_phase', 12).notNullable().defaultTo('done');
      t.integer('gateway_attempt_count').notNullable().defaultTo(0);
      t.timestamp('gateway_next_attempt_at', { useTz: true });
      t.timestamp('gateway_lease_until', { useTz: true });
      t.uuid('gateway_lease_token');
      t.string('gateway_error_code', 64);
      t.index(['gateway_phase', 'gateway_next_attempt_at']);
    });
    await knex.raw(`ALTER TABLE ${table}
      ADD CONSTRAINT ${table}_gateway_phase_check CHECK(gateway_phase IN ('init','query','done')),
      ADD CONSTRAINT ${table}_gateway_attempt_check CHECK(gateway_attempt_count >= 0)`);
  }
  await knex.raw(`ALTER TABLE payment_transactions ADD CONSTRAINT payment_gateway_check
    CHECK(gateway IN ('simulator','momo_sandbox'))`);
};

exports.down = async function (knex) {
  for (const table of ['payment_refunds', 'payment_transactions']) {
    await knex.schema.alterTable(table, (t) => {
      t.dropColumns(
        'gateway_phase',
        'gateway_attempt_count',
        'gateway_next_attempt_at',
        'gateway_lease_until',
        'gateway_lease_token',
        'gateway_error_code',
      );
    });
  }
  await knex.schema.alterTable('payment_transactions', (t) => {
    t.dropColumns('gateway', 'gateway_checkout_url', 'gateway_transaction_id');
  });
};
