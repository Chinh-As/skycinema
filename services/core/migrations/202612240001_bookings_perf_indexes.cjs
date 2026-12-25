/** @param {import('knex').Knex} knex */
exports.up = async function up(knex) {
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_seat_holds_active_expires
      ON seat_holds (expires_at ASC)
      WHERE status = 'active';

    CREATE INDEX IF NOT EXISTS idx_bookings_pending_payment_expires
      ON bookings (hold_expires_at ASC)
      WHERE status = 'pending_payment';

    CREATE INDEX IF NOT EXISTS idx_tickets_upper_ticket_code
      ON tickets (UPPER(ticket_code));
  `);
};

/** @param {import('knex').Knex} knex */
exports.down = async function down(knex) {
  await knex.raw(`
    DROP INDEX IF EXISTS idx_tickets_upper_ticket_code;
    DROP INDEX IF EXISTS idx_bookings_pending_payment_expires;
    DROP INDEX IF EXISTS idx_seat_holds_active_expires;
  `);
};
