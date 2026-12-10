exports.up = async function (knex) {
  await knex.schema.createTable('roles', (table) => {
    table.string('code', 20).primary();
    table.string('name', 50).notNullable();
    table.text('description').notNullable();
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('email', 255).notNullable();
    table.string('password_hash', 255).nullable();
    table.string('full_name', 120).notNullable();
    table.string('phone', 20).nullable();
    table
      .string('role', 20)
      .notNullable()
      .defaultTo('customer')
      .references('code')
      .inTable('roles')
      .onUpdate('RESTRICT')
      .onDelete('RESTRICT');
    table.string('status', 30).notNullable().defaultTo('pending_verification');
    table.timestamp('email_verified_at', { useTz: true }).nullable();
    table.timestamp('locked_at', { useTz: true }).nullable();
    table.string('locked_reason', 255).nullable();
    table.timestamp('last_login_at', { useTz: true }).nullable();
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table
      .timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
  });

  await knex.raw(`
    ALTER TABLE users
    ADD CONSTRAINT chk_users_status
    CHECK (status IN ('pending_verification', 'active', 'locked'))
  `);

  await knex.raw(`
    CREATE UNIQUE INDEX uq_users_email_lower
    ON users (LOWER(email))
  `);

  await knex.raw(`
    CREATE INDEX idx_users_role_status
    ON users (role, status)
  `);

  await knex.schema.createTable('user_cinema_assignments', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    // FK to cinemas(id) will be added in a follow-up migration after cinemas schema is merged.
    table.uuid('cinema_id').notNullable();
    table
      .uuid('assigned_by')
      .nullable()
      .references('id')
      .inTable('users')
      .onDelete('SET NULL');
    table
      .timestamp('assigned_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    table.unique(['user_id', 'cinema_id']);
  });

  await knex.raw(`
    CREATE INDEX idx_user_cinema_assignments_cinema_id
    ON user_cinema_assignments (cinema_id)
  `);

  await knex.schema.createTable('refresh_tokens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.uuid('family_id').notNullable();
    table.specificType('token_hash', 'char(64)').notNullable().unique();
    table
      .uuid('replaced_by_token_id')
      .nullable()
      .references('id')
      .inTable('refresh_tokens')
      .onDelete('SET NULL');
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('revoked_at', { useTz: true }).nullable();
    table.string('revoked_reason', 50).nullable();
    table.string('user_agent', 255).nullable();
    table.string('ip_address', 45).nullable();
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
  });

  await knex.raw(`
    CREATE INDEX idx_refresh_tokens_user_active
    ON refresh_tokens (user_id, expires_at)
    WHERE revoked_at IS NULL
  `);

  await knex.raw(`
    CREATE INDEX idx_refresh_tokens_family_id
    ON refresh_tokens (family_id)
  `);

  await knex.schema.createTable('user_action_tokens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('user_id')
      .notNullable()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('purpose', 30).notNullable();
    table.specificType('token_hash', 'char(64)').notNullable().unique();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('used_at', { useTz: true }).nullable();
    table.timestamp('revoked_at', { useTz: true }).nullable();
    table
      .timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
  });

  await knex.raw(`
    ALTER TABLE user_action_tokens
    ADD CONSTRAINT chk_user_action_tokens_purpose
    CHECK (purpose IN ('email_verification', 'password_reset'))
  `);

  await knex.raw(`
    CREATE INDEX idx_user_action_tokens_user_purpose_active
    ON user_action_tokens (user_id, purpose)
    WHERE used_at IS NULL AND revoked_at IS NULL
  `);
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('user_action_tokens');
  await knex.schema.dropTableIfExists('refresh_tokens');
  await knex.schema.dropTableIfExists('user_cinema_assignments');
  await knex.schema.dropTableIfExists('users');
  await knex.schema.dropTableIfExists('roles');
};
