const knexFactory = require('knex');
const bcrypt = require('bcrypt');
const knexConfig = require('../knexfile.cjs');
const {
  DEMO_PLAIN_PASSWORD,
  DEMO_ROLES,
  DEMO_USERS,
  DEMO_CINEMA_ASSIGNMENTS,
} = require('./auth-demo-data.cjs');

async function main() {
  const db = knexFactory(knexConfig);
  try {
    const now = new Date();
    const demoPasswordHash = await bcrypt.hash(DEMO_PLAIN_PASSWORD, 10);

    await db.transaction(async (trx) => {
      await trx('roles')
        .insert(DEMO_ROLES)
        .onConflict('code')
        .merge(['name', 'description']);

      await trx('users')
        .insert(
          DEMO_USERS.map((user) => ({
            ...user,
            password_hash: demoPasswordHash,
            status: 'active',
            email_verified_at: now,
            locked_at: null,
            locked_reason: null,
            updated_at: now,
          })),
        )
        .onConflict('id')
        .merge([
          'email',
          'password_hash',
          'full_name',
          'phone',
          'role',
          'status',
          'email_verified_at',
          'locked_at',
          'locked_reason',
          'updated_at',
        ]);

      const demoUserIds = DEMO_USERS.map((user) => user.id);
      await trx('user_cinema_assignments')
        .whereIn('user_id', demoUserIds)
        .del();

      await trx('user_cinema_assignments')
        .insert(DEMO_CINEMA_ASSIGNMENTS)
        .onConflict('id')
        .merge(['user_id', 'cinema_id', 'assigned_by', 'assigned_at']);
    });

    console.log(
      'Đã reset 4 tài khoản demo Auth (admin, manager, staff, customer).',
    );
  } finally {
    await db.destroy();
  }
}

main().catch((err) => {
  console.error('Không thể reset tài khoản demo:', err);
  process.exit(1);
});
