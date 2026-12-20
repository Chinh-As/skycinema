const SEED_HOLD_01 = '11111111-1111-4111-8111-111111111101';
const SEED_HOLD_02 = '11111111-1111-4111-8111-111111111102';
const SEED_BOOKING_01 = '22222222-2222-4222-8222-222222222201';
const SEED_BOOKING_02 = '22222222-2222-4222-8222-222222222202';

exports.seed = async function (knex) {
  const now = new Date();
  const createdAt = new Date(now.getTime() - 2 * 60 * 60 * 1000);
  const expiresAt = new Date(createdAt.getTime() + 5 * 60 * 1000);

  await knex('seat_holds')
    .insert([
      {
        id: SEED_HOLD_01,
        showtime_id: 'demo-showtime-01',
        holder_type: 'guest',
        user_id: null,
        guest_session_hash: 'seed-guest-hash-01',
        status: 'converted',
        expires_at: expiresAt,
        converted_at: now,
        created_at: createdAt,
        updated_at: now,
      },
      {
        id: SEED_HOLD_02,
        showtime_id: 'demo-showtime-02',
        holder_type: 'guest',
        user_id: null,
        guest_session_hash: 'seed-guest-hash-02',
        status: 'converted',
        expires_at: expiresAt,
        converted_at: now,
        created_at: createdAt,
        updated_at: now,
      },
    ])
    .onConflict('id')
    .ignore();

  await knex('bookings')
    .insert([
      {
        id: SEED_BOOKING_01,
        booking_code: 'SKC-SEED-ST01',
        seat_hold_id: SEED_HOLD_01,
        showtime_id: 'demo-showtime-01',
        user_id: null,
        guest_session_hash: 'seed-guest-hash-01',
        customer_name: 'Khách Mẫu 01',
        customer_email: 'seed01@skycinema.local',
        customer_phone: '0900000001',
        seats_subtotal_vnd: 340000,
        combos_subtotal_vnd: 0,
        total_vnd: 340000,
        status: 'confirmed',
        hold_expires_at: expiresAt,
        confirmed_at: now,
        created_at: createdAt,
        updated_at: now,
      },
      {
        id: SEED_BOOKING_02,
        booking_code: 'SKC-SEED-ST02',
        seat_hold_id: SEED_HOLD_02,
        showtime_id: 'demo-showtime-02',
        user_id: null,
        guest_session_hash: 'seed-guest-hash-02',
        customer_name: 'Khách Mẫu 02',
        customer_email: 'seed02@skycinema.local',
        customer_phone: '0900000002',
        seats_subtotal_vnd: 150000,
        combos_subtotal_vnd: 0,
        total_vnd: 150000,
        status: 'confirmed',
        hold_expires_at: expiresAt,
        confirmed_at: now,
        created_at: createdAt,
        updated_at: now,
      },
    ])
    .onConflict('id')
    .ignore();

  await knex('booking_seats')
    .insert([
      {
        booking_id: SEED_BOOKING_01,
        showtime_id: 'demo-showtime-01',
        seat_id: 'seat-B3',
        seat_code: 'B3',
        seat_type: 'standard',
        seat_count: 1,
        unit_price_vnd: 75000,
        is_active: true,
        created_at: now,
      },
      {
        booking_id: SEED_BOOKING_01,
        showtime_id: 'demo-showtime-01',
        seat_id: 'seat-B4',
        seat_code: 'B4',
        seat_type: 'standard',
        seat_count: 1,
        unit_price_vnd: 75000,
        is_active: true,
        created_at: now,
      },
      {
        booking_id: SEED_BOOKING_01,
        showtime_id: 'demo-showtime-01',
        seat_id: 'seat-E3',
        seat_code: 'E3',
        seat_type: 'vip',
        seat_count: 1,
        unit_price_vnd: 95000,
        is_active: true,
        created_at: now,
      },
      {
        booking_id: SEED_BOOKING_01,
        showtime_id: 'demo-showtime-01',
        seat_id: 'seat-E4',
        seat_code: 'E4',
        seat_type: 'vip',
        seat_count: 1,
        unit_price_vnd: 95000,
        is_active: true,
        created_at: now,
      },
      {
        booking_id: SEED_BOOKING_02,
        showtime_id: 'demo-showtime-02',
        seat_id: 'seat-A1',
        seat_code: 'A1',
        seat_type: 'standard',
        seat_count: 1,
        unit_price_vnd: 75000,
        is_active: true,
        created_at: now,
      },
      {
        booking_id: SEED_BOOKING_02,
        showtime_id: 'demo-showtime-02',
        seat_id: 'seat-A2',
        seat_code: 'A2',
        seat_type: 'standard',
        seat_count: 1,
        unit_price_vnd: 75000,
        is_active: true,
        created_at: now,
      },
    ])
    .onConflict(['booking_id', 'seat_id'])
    .ignore();
};
