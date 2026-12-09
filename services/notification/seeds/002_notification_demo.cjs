// Inert fixture only: seed never sends email, creates pending jobs or resets live rows.
exports.seed = async function (knex) {
  await knex.transaction(async (trx) => {
    const id = '00000000-0000-4000-8000-000000000701';
    const at = '2026-12-07T00:00:00.000Z';
    const inserted = await trx('notification_jobs')
      .insert({
        id,
        caller_service: 'local-demo',
        idempotency_key: 'seed-email-001',
        request_hash: '0'.repeat(64),
        template_key: 'demo',
        template_version: 1,
        recipient_email: 'demo@example.test',
        reference_type: 'demo',
        reference_id: 'seed-email-001',
        payload_expires_at: at,
        status: 'cancelled',
        attempt_count: 0,
        max_attempts: 1,
        next_attempt_at: null,
        created_at: at,
        updated_at: at,
      })
      .onConflict(['caller_service', 'idempotency_key'])
      .ignore()
      .returning('id');
    // No sent fixture: do not claim SMTP accepted a message that was never sent.
    if (!inserted.length) return;
  });
};
