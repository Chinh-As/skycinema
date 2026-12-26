require('dotenv').config();
const { Client } = require('pg');
const NAMES = ['sky_payment', 'sky_notification'];

async function prepareDatabases(client, apply = false) {
  const output = [];
  for (const name of NAMES) {
    const found = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [name],
    );
    let status = found.rowCount ? 'exists' : 'planned';
    if (!found.rowCount && apply) {
      // Names come exclusively from the fixed list above; never interpolate user input.
      try {
        await client.query('CREATE DATABASE ' + name);
        status = 'created';
      } catch (error) {
        if (error.code !== '42P04') throw error;
        status = 'exists';
      }
    }
    output.push({ database: name, status });
  }
  return output;
}
async function run() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--apply') || args.length > 1)
    throw Error('Dùng node scripts/prepare-cloud-databases.cjs [--apply]');
  if (!process.env.DATABASE_URL)
    throw Error('Cần DATABASE_URL để kết nối instance hiện có');
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 15000,
  });
  try {
    await client.connect();
    for (const row of await prepareDatabases(client, args.includes('--apply')))
      console.log(JSON.stringify(row));
  } finally {
    await client.end();
  }
}
module.exports = { prepareDatabases };
if (require.main === module)
  run().catch((error) => {
    console.error('Chuẩn bị database thất bại', {
      code: error.code || 'CONFIGURATION_ERROR',
    });
    process.exitCode = 1;
  });
