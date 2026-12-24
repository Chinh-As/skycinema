exports.up = async function (knex) {
  await knex.raw(`
    CREATE TABLE core_notification_outbox (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      idempotency_key VARCHAR(128) NOT NULL UNIQUE,
      template_key VARCHAR(40) NOT NULL CHECK (
        template_key IN (
          'verify_email',
          'reset_password',
          'booking_ticket',
          'booking_cancelled',
          'payment_refund_required'
        )
      ),
      recipient_email VARCHAR(254) NOT NULL,
      reference_type VARCHAR(24) NOT NULL CHECK (reference_type IN ('user', 'booking')),
      reference_id VARCHAR(128) NOT NULL,
      payload JSONB NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (
        status IN ('pending', 'sending', 'retry_wait', 'sent', 'dead')
      ),
      attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
      next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      locked_until TIMESTAMPTZ NULL,
      last_error_code VARCHAR(64) NULL,
      sent_at TIMESTAMPTZ NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX idx_core_notification_outbox_dispatch
      ON core_notification_outbox (status, next_attempt_at)
      WHERE status IN ('pending', 'retry_wait');

    CREATE INDEX idx_core_notification_outbox_sending_lease
      ON core_notification_outbox (locked_until)
      WHERE status = 'sending';
  `);

  await knex.raw(`
    ALTER TABLE bookings
      ADD COLUMN IF NOT EXISTS refund_status VARCHAR(16) NOT NULL DEFAULT 'none'
        CONSTRAINT chk_bookings_refund_status
        CHECK (refund_status IN ('none', 'required', 'pending', 'refunded', 'failed')),
      ADD COLUMN IF NOT EXISTS refund_id UUID NULL,
      ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ NULL,
      ADD COLUMN IF NOT EXISTS refunded_by UUID NULL REFERENCES users(id) ON DELETE SET NULL;

    CREATE INDEX IF NOT EXISTS idx_bookings_refund_status
      ON bookings (refund_status)
      WHERE refund_status IN ('required', 'pending', 'failed');
  `);
};

exports.down = async function (knex) {
  await knex.raw(`
    DROP INDEX IF EXISTS idx_bookings_refund_status;
    ALTER TABLE bookings
      DROP COLUMN IF EXISTS refunded_by,
      DROP COLUMN IF EXISTS refunded_at,
      DROP COLUMN IF EXISTS refund_id,
      DROP COLUMN IF EXISTS refund_status;
  `);
  await knex.schema.dropTableIfExists('core_notification_outbox');
};
