exports.up = async function (knex) {
  await knex.schema.createTable('combos', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('cinema_id')
      .notNullable()
      .references('cinemas.id')
      .onDelete('RESTRICT');
    t.string('code', 32).notNullable();
    t.string('name', 120).notNullable();
    t.text('description').notNullable().defaultTo('');
    t.text('image_url');
    t.integer('price_vnd').notNullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamps(true, true);
    t.unique(['cinema_id', 'code']);
    t.check('price_vnd >= 0');
  });
};
exports.down = async function (knex) {
  await knex.schema.dropTable('combos');
};
