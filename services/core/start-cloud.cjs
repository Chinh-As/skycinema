const knex = require('knex');

async function start() {
  process.chdir(__dirname);
  const database = knex(require('./knexfile.cjs'));
  try {
    await database.migrate.latest();
    if (process.env.CINEMA_DEMO_SEED === 'true') {
      const { seedCinemaDemo } = require('./scripts/seed-cinema-demo.cjs');
      await seedCinemaDemo(database, process.env.CINEMA_DEMO_PASSWORD);
      console.log('Cinema demo seed completed');
    }
  } finally {
    await database.destroy();
  }
  await import('./dist/server.js');
}

start().catch((error) => {
  console.error('Core startup failed', {
    code: error.code || 'STARTUP_ERROR',
    message: error.message,
  });
  process.exitCode = 1;
});
