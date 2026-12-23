exports.up = async function (knex) {
  await knex.raw(`
    ALTER TABLE notification_jobs
      DROP CONSTRAINT IF EXISTS notification_job_template,
      ADD CONSTRAINT notification_job_template CHECK (
        template_key IN (
          'demo',
          'verify_email',
          'reset_password',
          'booking_ticket',
          'booking_cancelled',
          'payment_refund_required'
        )
      );
  `);
};

exports.down = async function (knex) {
  await knex.raw(`
    DELETE FROM notification_attempts
    WHERE job_id IN (
      SELECT id FROM notification_jobs WHERE template_key = 'payment_refund_required'
    );
    DELETE FROM notification_jobs WHERE template_key = 'payment_refund_required';
    ALTER TABLE notification_jobs
      DROP CONSTRAINT IF EXISTS notification_job_template,
      ADD CONSTRAINT notification_job_template CHECK (
        template_key IN (
          'demo',
          'verify_email',
          'reset_password',
          'booking_ticket',
          'booking_cancelled'
        )
      );
  `);
};
