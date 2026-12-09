exports.up = async function (knex) {
  await knex.schema.createTable('price_rules', (table) => {
    table
      .uuid('showtime_id')
      .notNullable()
      .references('showtimes.id')
      .onDelete('CASCADE');
    table.string('seat_type', 8).notNullable();
    table.integer('price_vnd').notNullable();
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table
      .timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table.primary(['showtime_id', 'seat_type']);
    table.check(
      "seat_type IN ('standard', 'vip', 'couple')",
      [],
      'price_rules_seat_type',
    );
    table.check('price_vnd >= 0', [], 'price_rules_nonnegative_price');
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTable('price_rules');
};
