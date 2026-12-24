import type { Knex } from 'knex';
import knexFactory from 'knex';

export async function createPgTestDb(connectionUrl: string): Promise<Knex> {
  const db = knexFactory({
    client: 'pg',
    connection: connectionUrl,
    pool: { min: 0, max: 5 },
    migrations: {
      directory: 'services/core/migrations',
      extension: 'cjs',
    },
    seeds: {
      directory: 'services/core/seeds',
      extension: 'cjs',
    },
  });

  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.raw('SELECT 1'),
      new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(
          () => reject(new Error('DB connection timeout')),
          5000,
        );
      }),
    ]);
    await db.migrate.latest();
    return db;
  } catch (err) {
    await db.destroy().catch(() => undefined);
    throw err;
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

export async function expireHoldForTestInPg(
  db: Knex,
  holdId: string,
): Promise<void> {
  await db.raw(
    `UPDATE seat_holds
     SET created_at = NOW() - interval '6 minutes',
         expires_at = NOW() - interval '1 second',
         updated_at = NOW()
     WHERE id = ?`,
    [holdId],
  );
}
