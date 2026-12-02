require('dotenv').config();
module.exports = {
  client: 'pg',
  connection: process.env.DATABASE_URL,
  pool: { min: 0, max: 5 },
  migrations: { directory: './migrations', extension: 'cjs' },
  seeds: { directory: './seeds', extension: 'cjs' },
};
