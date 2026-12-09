function addIdentityAndTimestamps(table, knex) {
  table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
  table
    .timestamp('created_at', { useTz: true })
    .notNullable()
    .defaultTo(knex.fn.now());
  table
    .timestamp('updated_at', { useTz: true })
    .notNullable()
    .defaultTo(knex.fn.now());
}

exports.up = async function (knex) {
  await knex.schema.createTable('cinemas', (table) => {
    addIdentityAndTimestamps(table, knex);
    table
      .string('code', 32)
      .notNullable()
      .unique({ indexName: 'cinemas_code_unique' });
    table.string('name', 120).notNullable();
    table.string('address', 255).notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.check("code ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'", [], 'cinemas_code_format');
    table.check(
      "btrim(name) <> '' AND btrim(address) <> ''",
      [],
      'cinemas_text_not_blank',
    );
  });

  await knex.schema.createTable('rooms', (table) => {
    addIdentityAndTimestamps(table, knex);
    table
      .uuid('cinema_id')
      .notNullable()
      .references('cinemas.id')
      .onDelete('RESTRICT');
    table.string('code', 32).notNullable();
    table.string('name', 120).notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.unique(['cinema_id', 'code'], {
      indexName: 'rooms_cinema_code_unique',
    });
    table.check("code ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'", [], 'rooms_code_format');
    table.check("btrim(name) <> ''", [], 'rooms_name_not_blank');
  });

  await knex.schema.createTable('seats', (table) => {
    addIdentityAndTimestamps(table, knex);
    table
      .uuid('room_id')
      .notNullable()
      .references('rooms.id')
      .onDelete('RESTRICT');
    table.string('code', 32).notNullable();
    table.string('row_label', 3).notNullable();
    table.smallint('column_number').notNullable();
    table.string('seat_type', 8).notNullable();
    table.unique(['room_id', 'code']);
    table.unique(['room_id', 'row_label', 'column_number']);
    table.check("code ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$'", [], 'seats_code_format');
    table.check("row_label ~ '^[A-Z]{1,3}$'", [], 'seats_row_label_format');
    table.check('column_number BETWEEN 1 AND 100', [], 'seats_column_range');
    table.check(
      "seat_type IN ('standard', 'vip', 'couple')",
      [],
      'seats_type_allowed',
    );
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTable('seats');
  await knex.schema.dropTable('rooms');
  await knex.schema.dropTable('cinemas');
};
