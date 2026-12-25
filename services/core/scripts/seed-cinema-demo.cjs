const { DEMO_PLAIN_PASSWORD } = require('./auth-demo-data.cjs');
const { seedDemoUsers } = require('../seeds/002_auth_demo.cjs');

// Deliberately omit historical bookings, transactions and default local credentials.
const catalog = [
  require('../seeds/003_movies_demo.cjs'),
  require('../seeds/004_cinemas_demo.cjs'),
  require('../seeds/007_combos.cjs'),
  require('../seeds/008_cinema_network.cjs'),
  require('../seeds/009_shared_showtimes_demo.cjs'),
  require('../seeds/010_showtime_operations_demo.cjs'),
];

async function seedCinemaDemo(database, password) {
  if (
    password !== undefined &&
    (password.trim().length < 16 ||
      Buffer.byteLength(password) > 72 ||
      password.trim() === DEMO_PLAIN_PASSWORD)
  ) {
    throw new Error(
      'Use a private demo password of at least 16 characters and at most 72 bytes, or unset CINEMA_DEMO_PASSWORD.',
    );
  }
  await database.transaction(async (trx) => {
    await trx.raw(
      "select pg_advisory_xact_lock(hashtext('skycinema-catalog-demo'))",
    );
    for (const item of catalog) await item.seed(trx);
    if (password !== undefined) await seedDemoUsers(trx, password);
  });
}

module.exports = { seedCinemaDemo };
