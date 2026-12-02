import knex from 'knex';
import { env } from './config';
export const db = knex({
  client: 'pg',
  connection: env.DATABASE_URL,
  pool: {
    min: 0,
    max: 5,
    afterCreate(
      connection: import('pg').Client,
      done: (err: Error | null, conn: import('pg').Client) => void,
    ) {
      connection.query('SET statement_timeout TO 5000', (err) =>
        done(err, connection),
      );
    },
  },
});
