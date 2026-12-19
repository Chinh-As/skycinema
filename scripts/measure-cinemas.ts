import { once } from 'node:events';
import type { Knex } from 'knex';
import { createApp } from '../services/core/src/app';
import { db } from '../services/core/src/db';
import {
  scheduleListSchema,
  cinemaShowtimeLayoutResponseSchema,
  comboListSchema,
  showtimeSeatsResponseSchema,
} from '@skycinema/contracts';

// One ephemeral loopback server, 4 x (3 warm-ups + 25 samples) below the Core rate limit.
const server = createApp().listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing HTTP address');
  const base = 'http://127.0.0.1:' + address.port + '/api/v1';
  async function read(path: string) {
    const res = await fetch(base + path, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(path + ' HTTP ' + res.status);
    return res.json();
  }
  const list = '/showtimes?pageSize=20';
  const sample = scheduleListSchema.parse(await read(list));
  const show =
    sample.data.find(
      (s) => !s.onlineBookingClosed && s.capacityAtSale === 48,
    ) ?? sample.data.find((s) => !s.onlineBookingClosed);
  if (!show)
    throw new Error('Run the Core seeds to create bookable screenings first.');
  const root = '/showtimes/' + show.id;
  const paths = [
    [list, scheduleListSchema, 200],
    ['/combos?cinemaId=' + show.cinemaId, comboListSchema, 200],
    [root + '/seat-layout', cinemaShowtimeLayoutResponseSchema, 100],
    [root + '/seats', showtimeSeatsResponseSchema, 100],
  ] as const;
  console.log({
    date: new Date().toISOString(),
    node: process.version,
    postgres: (await db.raw('show server_version')).rows[0].server_version,
    showtimes: sample.pagination.total,
    capacity: show.capacityAtSale,
  });
  type Query = { sql: string; bindings: Knex.RawBinding[] };
  const plans = new Map<string, Query>();
  function capture(q: Query) {
    if (!/^select /i.test(q.sql)) return;
    if (
      q.sql.includes('from "showtimes" as "s"') &&
      q.sql.includes('as "onlineBookingClosed"')
    )
      plans.set('Schedule page', q);
    if (q.sql.includes('from "seats"') && q.sql.includes('order by length'))
      plans.set('Physical seats', q);
    if (q.sql.includes('from "booking_seats" as "bs"'))
      plans.set('Sold seats', q);
  }
  for (const [path, schema, target] of paths) {
    db.on('query', capture);
    for (let i = 0; i < 3; i++) schema.parse(await read(path));
    db.off('query', capture);
    const times: number[] = [];
    for (let i = 0; i < 25; i++) {
      const start = performance.now();
      const data = await read(path);
      times.push(performance.now() - start);
      schema.parse(data);
    }
    times.sort((a, b) => a - b);
    const pct = (p: number) =>
      times[Math.ceil(times.length * p) - 1].toFixed(2);
    console.log(path, {
      medianMs: pct(0.5),
      p95Ms: pct(0.95),
      maxMs: pct(1),
      overLimit: times.filter((t) => t >= target).length,
    });
  }
  if (plans.size !== 3)
    throw new Error('Expected three Core SELECT queries, found ' + plans.size);
  await db.transaction(
    async (trx) => {
      for (const [label, q] of plans) {
        // Replay only the captured SELECTs with their original parameter bindings.
        const sql = q.sql.replace(/\$\d+/g, '?');
        const result = await trx.raw(
          'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + sql,
          q.bindings,
        );
        const stats = result.rows[0]['QUERY PLAN'][0];
        console.log(label, {
          root: stats.Plan['Node Type'],
          rows: stats.Plan['Actual Rows'],
          sharedHits: stats.Plan['Shared Hit Blocks'],
          planningMs: stats['Planning Time'],
          executionMs: stats['Execution Time'],
        });
      }
    },
    { readOnly: true },
  );
} finally {
  server.close();
  await db.destroy();
}
