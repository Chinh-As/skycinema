exports.up = async function (knex) {
  await knex.schema.createTable('notification_jobs', (t) => {
    t.uuid('id').primary();
    t.string('caller_service', 32).notNullable();
    t.string('idempotency_key', 128).notNullable();
    t.specificType('request_hash', 'char(64)').notNullable();
    t.string('template_key', 40).notNullable();
    t.integer('template_version').notNullable().defaultTo(1);
    t.string('recipient_email', 254).notNullable();
    t.string('reference_type', 24).notNullable();
    t.string('reference_id', 128).notNullable();
    t.text('template_data_encrypted');
    t.smallint('payload_key_version');
    t.timestamp('payload_expires_at', { useTz: true }).notNullable();
    t.string('status', 16).notNullable().defaultTo('pending');
    t.integer('attempt_count').notNullable().defaultTo(0);
    t.smallint('max_attempts').notNullable().defaultTo(3);
    t.timestamp('next_attempt_at', { useTz: true }).defaultTo(knex.fn.now());
    t.timestamp('locked_until', { useTz: true });
    t.timestamp('sent_at', { useTz: true });
    t.string('last_error_code', 64);
    t.timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.unique(['caller_service', 'idempotency_key']);
    t.index(['status', 'next_attempt_at']);
    t.index(['reference_type', 'reference_id', 'created_at']);
    t.index(['payload_expires_at']);
  });
  await knex.raw(`ALTER TABLE notification_jobs
 ADD CONSTRAINT notification_job_status CHECK(status IN ('pending','sending','retry_wait','sent','failed','cancelled')),
 ADD CONSTRAINT notification_job_template CHECK(template_key IN ('demo','verify_email','reset_password','booking_ticket','booking_cancelled')),
 ADD CONSTRAINT notification_job_reference CHECK(reference_type IN ('user','booking','demo')),
 ADD CONSTRAINT notification_job_counts CHECK(attempt_count>=0 AND max_attempts BETWEEN 1 AND 5 AND template_version>0),
 ADD CONSTRAINT notification_job_payload CHECK((template_data_encrypted IS NULL)=(payload_key_version IS NULL)),
 ADD CONSTRAINT notification_job_sent_at CHECK((status='sent')=(sent_at IS NOT NULL))`);
  await knex.raw(
    "CREATE INDEX notification_jobs_sending_lease ON notification_jobs(locked_until) WHERE status='sending'",
  );
  await knex.schema.createTable('notification_attempts', (t) => {
    t.uuid('id').primary();
    t.uuid('job_id')
      .notNullable()
      .references('id')
      .inTable('notification_jobs')
      .onDelete('RESTRICT');
    t.integer('attempt_no').notNullable();
    t.string('status', 16).notNullable().defaultTo('sending');
    t.string('smtp_message_id', 255);
    t.string('error_code', 64);
    t.timestamp('started_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
    t.timestamp('finished_at', { useTz: true });
    t.unique(['job_id', 'attempt_no']);
    t.index(['job_id', 'started_at']);
  });
  await knex.raw(`ALTER TABLE notification_attempts
 ADD CONSTRAINT notification_attempt_status CHECK(status IN ('sending','accepted','rejected','unknown')),
 ADD CONSTRAINT notification_attempt_number CHECK(attempt_no>0),
 ADD CONSTRAINT notification_attempt_finished CHECK((status='sending')=(finished_at IS NULL)),
 ADD CONSTRAINT notification_attempt_order CHECK(finished_at IS NULL OR finished_at>=started_at)`);
};
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('notification_attempts');
  await knex.schema.dropTableIfExists('notification_jobs');
};
