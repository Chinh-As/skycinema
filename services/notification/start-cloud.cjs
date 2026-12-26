const knex = require('knex');

async function start() {
  process.chdir(__dirname);
  const database = knex(require('./knexfile.cjs'));
  try {
    await database.migrate.latest();
  } finally {
    await database.destroy();
  }
  await import('./dist/server.js');
}

start().catch((error) => {
  console.error('Notification startup failed', {
    code: error.code || 'STARTUP_ERROR',
  });
  process.exitCode = 1;
});
