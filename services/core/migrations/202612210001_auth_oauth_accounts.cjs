exports.up = async function (knex) {
  await knex.schema.createTable('user_oauth_accounts', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('provider', 30).notNullable();
    table.string('provider_user_id', 255).notNullable();
    table.string('provider_email', 255).notNullable();
    table
      .timestamp('linked_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table.unique(['user_id', 'provider']);
    table.unique(['provider', 'provider_user_id']);
  });

  await knex.raw(`
    ALTER TABLE user_oauth_accounts
    ADD CONSTRAINT chk_user_oauth_accounts_provider
    CHECK (provider IN ('google'))
  `);
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('user_oauth_accounts');
};
