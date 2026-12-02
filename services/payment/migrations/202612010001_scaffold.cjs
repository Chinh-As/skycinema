exports.up = async function (knex) {
  await knex.schema.createTable('scaffold_metadata', (table) => {
    table.string('key').primary();
    table.string('value').notNullable();
  });
};
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('scaffold_metadata');
};
