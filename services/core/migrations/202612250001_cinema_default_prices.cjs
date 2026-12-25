exports.up = async function (knex) {
  await knex.schema.createTable('cinema_default_prices', (table) => {
    table
      .uuid('cinema_id')
      .primary()
      .references('cinemas.id')
      .onDelete('CASCADE');
    for (const type of ['standard', 'vip', 'couple']) {
      table.integer(type).notNullable();
      table.check(`${type} BETWEEN 1 AND ${Math.floor(2147483647 / 208)}`);
    }
  });
};
exports.down = async function (knex) {
  await knex.schema.dropTable('cinema_default_prices');
};
