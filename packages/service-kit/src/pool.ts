import knex, { type Knex } from 'knex';
import type { Client } from 'pg';

export interface KnexPoolOptions {
  connection: string;
  min?: number;
  max?: number;
  idleTimeoutMs?: number;
  acquireTimeoutMs?: number;
  statementTimeoutMs?: number;
}

export function createKnexPool({
  connection,
  min = 2,
  max = 10,
  idleTimeoutMs = 30_000,
  acquireTimeoutMs = 10_000,
  statementTimeoutMs = 10_000,
}: KnexPoolOptions): Knex {
  return knex({
    client: 'pg',
    connection,
    acquireConnectionTimeout: acquireTimeoutMs,
    pool: {
      min,
      max,
      idleTimeoutMillis: idleTimeoutMs,
      afterCreate(
        conn: Client,
        done: (err: Error | null, connection: Client) => void,
      ) {
        const timeout = Number.isFinite(statementTimeoutMs)
          ? Math.max(0, Math.trunc(statementTimeoutMs))
          : 10_000;
        conn.query(`SET statement_timeout TO ${timeout}`, (err) =>
          done(err, conn),
        );
      },
    },
  });
}

export interface PoolMetricsSnapshot {
  used: number;
  free: number;
  pendingAcquires: number;
  pendingCreates: number;
}

export function readKnexPoolStats(database: Knex): PoolMetricsSnapshot {
  const pool = (
    database.client as {
      pool?: {
        numUsed?: () => number;
        numFree?: () => number;
        numPendingAcquires?: () => number;
        numPendingCreates?: () => number;
      };
    }
  )?.pool;
  return {
    used: pool?.numUsed?.() ?? 0,
    free: pool?.numFree?.() ?? 0,
    pendingAcquires: pool?.numPendingAcquires?.() ?? 0,
    pendingCreates: pool?.numPendingCreates?.() ?? 0,
  };
}
