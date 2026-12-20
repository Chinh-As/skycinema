exports.up = async function (knex) {
  await knex.schema.alterTable('rooms', (t) =>
    t.integer('layout_version').notNullable().defaultTo(0),
  );
};
exports.down = async function (knex) {
  await knex.schema.alterTable('rooms', (t) => t.dropColumn('layout_version'));
};
