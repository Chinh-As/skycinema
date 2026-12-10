const { createHash } = require('node:crypto');
// Terminal demo records only. No callbacks, refunds, real payments or status reset on conflict.
exports.seed = async function (knex) {
  for (const [i, status] of ['succeeded', 'failed', 'expired'].entries()) {
    const bookingRef = 'DEMO-PAYMENT-' + (i + 1),
      createdAt = '2026-12-07T00:00:00.000Z',
      expiresAtIso = '2026-12-07T00:05:00.000Z',
      description = 'Giao dich mau ' + status;
    const payload = {
      bookingRef,
      amountVnd: 95000,
      currency: 'VND',
      expiresAtIso,
      description,
    };
    await knex('payment_transactions')
      .insert({
        id: '00000000-0000-4000-8000-00000000080' + (i + 1),
        booking_ref: bookingRef,
        caller_service: 'core',
        idempotency_key: 'seed-payment-' + (i + 1),
        request_hash: createHash('sha256')
          .update(JSON.stringify(payload))
          .digest('hex'),
        amount_vnd: 95000,
        currency: 'VND',
        description,
        status,
        expires_at: expiresAtIso,
        completed_at:
          status === 'expired' ? expiresAtIso : '2026-12-07T00:01:00.000Z',
        created_at: createdAt,
        updated_at: createdAt,
      })
      .onConflict(['caller_service', 'idempotency_key'])
      .ignore();
  }
};
