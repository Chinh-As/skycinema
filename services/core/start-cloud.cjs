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
  console.error('Core startup failed', {
    code: error.code || 'STARTUP_ERROR',
    message: error.message,
  });
  process.exitCode = 1;
});
