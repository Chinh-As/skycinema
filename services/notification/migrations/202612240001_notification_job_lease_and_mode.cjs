exports.up = async function (knex) {
  await knex.schema.alterTable('notification_jobs', (t) => {
    t.string('dispatch_mode', 16).notNullable().defaultTo('async');
    t.uuid('lease_token');
  });
  await knex.schema.alterTable('notification_attempts', (t) => {
    t.uuid('lease_token');
  });
  await knex.raw(
    "UPDATE notification_jobs SET dispatch_mode = 'sync' WHERE next_attempt_at IS NULL OR template_key = 'demo'",
  );
  await knex.raw(
    "ALTER TABLE notification_jobs ADD CONSTRAINT notification_job_dispatch_mode CHECK(dispatch_mode IN ('sync','async'))",
  );
  await knex.raw(
    "CREATE INDEX notification_jobs_async_due ON notification_jobs(next_attempt_at) WHERE dispatch_mode = 'async' AND status IN ('pending','retry_wait')",
  );
};

exports.down = async function (knex) {
  await knex.raw('DROP INDEX IF EXISTS notification_jobs_async_due');
  await knex.raw(
    'ALTER TABLE notification_jobs DROP CONSTRAINT IF EXISTS notification_job_dispatch_mode',
  );
  await knex.schema.alterTable('notification_attempts', (t) => {
    t.dropColumn('lease_token');
  });
  await knex.schema.alterTable('notification_jobs', (t) => {
    t.dropColumn('lease_token');
    t.dropColumn('dispatch_mode');
  });
};
