exports.up = async function (knex) {
  await knex.raw(`
    CREATE TABLE seat_holds (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      showtime_id TEXT NOT NULL,
      holder_type TEXT NOT NULL CHECK (holder_type IN ('user', 'guest')),
      user_id TEXT NULL,
      guest_session_hash TEXT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'converted', 'released', 'expired')),
      expires_at TIMESTAMPTZ NOT NULL,
      released_at TIMESTAMPTZ NULL,
      converted_at TIMESTAMPTZ NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT chk_seat_holds_expires_after_created CHECK (expires_at > created_at),
      CONSTRAINT chk_seat_holds_holder_identity CHECK (
        (holder_type = 'user' AND user_id IS NOT NULL AND guest_session_hash IS NULL)
        OR
        (holder_type = 'guest' AND guest_session_hash IS NOT NULL AND user_id IS NULL)
      )
    );

    CREATE INDEX idx_seat_holds_showtime_status_exp
      ON seat_holds (showtime_id, status, expires_at);

    CREATE UNIQUE INDEX uq_seat_holds_active_holder_user
      ON seat_holds (showtime_id, user_id)
      WHERE status = 'active' AND user_id IS NOT NULL;

    CREATE UNIQUE INDEX uq_seat_holds_active_holder_guest
      ON seat_holds (showtime_id, guest_session_hash)
      WHERE status = 'active' AND guest_session_hash IS NOT NULL;
  `);

  await knex.raw(`
    CREATE TABLE seat_hold_items (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      hold_id UUID NOT NULL REFERENCES seat_holds(id) ON DELETE CASCADE,
      showtime_id TEXT NOT NULL,
      seat_id TEXT NOT NULL,
      seat_code TEXT NOT NULL,
      seat_type TEXT NOT NULL CHECK (seat_type IN ('standard', 'vip', 'couple')),
      seat_count INTEGER NOT NULL CHECK (seat_count IN (1, 2)),
      unit_price_vnd INTEGER NOT NULL CHECK (unit_price_vnd >= 0),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_seat_hold_items_hold_seat UNIQUE (hold_id, seat_id)
    );

    CREATE INDEX idx_seat_hold_items_hold_id ON seat_hold_items (hold_id);
    CREATE INDEX idx_seat_hold_items_showtime_id ON seat_hold_items (showtime_id);

    CREATE UNIQUE INDEX uq_seat_hold_items_active_seat
      ON seat_hold_items (showtime_id, seat_id)
      WHERE is_active = TRUE;
  `);

  await knex.raw(`
    CREATE TABLE bookings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_code TEXT NOT NULL UNIQUE,
      seat_hold_id UUID NOT NULL UNIQUE REFERENCES seat_holds(id) ON DELETE RESTRICT,
      showtime_id TEXT NOT NULL,
      user_id TEXT NULL,
      guest_session_hash TEXT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      seats_subtotal_vnd INTEGER NOT NULL CHECK (seats_subtotal_vnd >= 0),
      combos_subtotal_vnd INTEGER NOT NULL DEFAULT 0 CHECK (combos_subtotal_vnd >= 0),
      total_vnd INTEGER NOT NULL CHECK (total_vnd = seats_subtotal_vnd + combos_subtotal_vnd),
      status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired')),
      hold_expires_at TIMESTAMPTZ NOT NULL,
      confirmed_at TIMESTAMPTZ NULL,
      cancelled_at TIMESTAMPTZ NULL,
      expired_at TIMESTAMPTZ NULL,
      cancellation_reason TEXT NULL,
      payment_transaction_ref TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX idx_bookings_showtime_id ON bookings (showtime_id);
    CREATE INDEX idx_bookings_user_id ON bookings (user_id);
    CREATE INDEX idx_bookings_created_at ON bookings (created_at);
    CREATE INDEX idx_bookings_code_email_lower
      ON bookings (UPPER(booking_code), LOWER(customer_email));
  `);

  await knex.raw(`
    CREATE TABLE booking_seats (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      showtime_id TEXT NOT NULL,
      seat_id TEXT NOT NULL,
      seat_code TEXT NOT NULL,
      seat_type TEXT NOT NULL CHECK (seat_type IN ('standard', 'vip', 'couple')),
      seat_count INTEGER NOT NULL CHECK (seat_count IN (1, 2)),
      unit_price_vnd INTEGER NOT NULL CHECK (unit_price_vnd >= 0),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_booking_seats_booking_seat UNIQUE (booking_id, seat_id)
    );

    CREATE INDEX idx_booking_seats_booking_id ON booking_seats (booking_id);
    CREATE INDEX idx_booking_seats_showtime_id ON booking_seats (showtime_id);

    CREATE UNIQUE INDEX uq_booking_seats_active_seat
      ON booking_seats (showtime_id, seat_id)
      WHERE is_active = TRUE;
  `);

  await knex.raw(`
    CREATE TABLE booking_combos (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      combo_id TEXT NOT NULL,
      combo_name TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price_vnd INTEGER NOT NULL CHECK (unit_price_vnd >= 0),
      line_total_vnd INTEGER NOT NULL CHECK (line_total_vnd = quantity * unit_price_vnd),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT uq_booking_combos_booking_combo UNIQUE (booking_id, combo_id)
    );

    CREATE INDEX idx_booking_combos_booking_id ON booking_combos (booking_id);
  `);

  await knex.raw(`
    CREATE TABLE tickets (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id UUID NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE RESTRICT,
      ticket_code TEXT NOT NULL UNIQUE,
      qr_payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'used', 'voided')),
      issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      voided_at TIMESTAMPTZ NULL
    );
  `);

  await knex.raw(`
    CREATE TABLE check_ins (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      ticket_id UUID NOT NULL UNIQUE REFERENCES tickets(id) ON DELETE RESTRICT,
      booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
      cinema_id TEXT NOT NULL,
      showtime_id TEXT NOT NULL,
      checked_in_by TEXT NOT NULL,
      checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX idx_check_ins_booking_id ON check_ins (booking_id);
    CREATE INDEX idx_check_ins_cinema_id ON check_ins (cinema_id);
    CREATE INDEX idx_check_ins_showtime_id ON check_ins (showtime_id);
  `);

  await knex.raw(`
    CREATE TABLE booking_status_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      from_status TEXT NULL CHECK (from_status IS NULL OR from_status IN ('pending_payment', 'confirmed', 'cancelled', 'expired')),
      to_status TEXT NOT NULL CHECK (to_status IN ('pending_payment', 'confirmed', 'cancelled', 'expired')),
      reason TEXT NOT NULL,
      actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'guest', 'staff', 'admin', 'system', 'payment_callback')),
      actor_id TEXT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX idx_booking_status_history_booking_id ON booking_status_history (booking_id);
    CREATE INDEX idx_booking_status_history_created_at ON booking_status_history (created_at);
  `);

  await knex.raw(`
    CREATE TABLE booking_payment_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      booking_id UUID NULL REFERENCES bookings(id) ON DELETE SET NULL,
      booking_code TEXT NOT NULL,
      payment_event_id TEXT NOT NULL UNIQUE,
      payment_transaction_id TEXT NOT NULL,
      callback_status TEXT NOT NULL CHECK (callback_status IN ('succeeded', 'failed')),
      amount_vnd INTEGER NOT NULL CHECK (amount_vnd >= 0),
      handling_outcome TEXT NOT NULL CHECK (handling_outcome IN ('confirmed', 'failed_expired_or_cancelled', 'late_payment_refund_required', 'amount_mismatch', 'booking_not_found')),
      confirmed_at TIMESTAMPTZ NOT NULL,
      received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX idx_booking_payment_events_booking_id ON booking_payment_events (booking_id);
    CREATE INDEX idx_booking_payment_events_booking_code ON booking_payment_events (booking_code);
    CREATE INDEX idx_booking_payment_events_tx_id ON booking_payment_events (payment_transaction_id);
  `);
};

exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('booking_payment_events');
  await knex.schema.dropTableIfExists('booking_status_history');
  await knex.schema.dropTableIfExists('check_ins');
  await knex.schema.dropTableIfExists('tickets');
  await knex.schema.dropTableIfExists('booking_combos');
  await knex.schema.dropTableIfExists('booking_seats');
  await knex.schema.dropTableIfExists('bookings');
  await knex.schema.dropTableIfExists('seat_hold_items');
  await knex.schema.dropTableIfExists('seat_holds');
};
