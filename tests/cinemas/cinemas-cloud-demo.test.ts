import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import bcrypt from 'bcrypt';
import knex, { type Knex } from 'knex';
import { expect, it } from 'vitest';

const { seedCinemaDemo } = createRequire(import.meta.url)(
  '../../services/core/scripts/seed-cinema-demo.cjs',
) as {
  seedCinemaDemo(db: Knex, password?: string): Promise<void>;
};
const connection = process.env.CINEMAS_TEST_DATABASE_URL;
it.skipIf(!connection)(
  'seeds the cloud catalog without default accounts or bookings, then preserves edits on rerun',
  async () => {
    const schema = 'cinema_cloud_' + randomUUID().replaceAll('-', '');
    const admin = knex({ client: 'pg', connection });
    const db = knex({
      client: 'pg',
      connection,
      searchPath: [schema, 'public'],
    });
    try {
      await admin.schema.createSchema(schema);
      await db.migrate.latest({
        directory: 'services/core/migrations',
        schemaName: schema,
      });
      await expect(seedCinemaDemo(db, 'SkyCinema@2026')).rejects.toThrow(
        /private demo password/,
      );
      await seedCinemaDemo(db);
      expect(await db('users').select('id')).toHaveLength(0);
      expect(await db('bookings').select('id')).toHaveLength(0);
      expect(await db('cinemas').select('id')).toHaveLength(3);
      expect(await db('combos').select('id')).toHaveLength(6);
      const ops = () =>
        db('cinema_report_showtimes')
          .where({ room_code: 'OPS-01', status: 'on_sale' })
          .first();
      const show = await ops();
      expect(show).toMatchObject({
        capacity_at_sale: 9,
        movie_title: 'Hexed: Thế Giới Phép Thuật',
      });
      const password = randomUUID();
      await seedCinemaDemo(db, password);
      const manager = await db('users').where({ role: 'manager' }).first();
      expect(await bcrypt.compare(password, manager.password_hash)).toBe(true);
      expect(
        await db('user_cinema_assignments')
          .where({ user_id: manager.id })
          .pluck('cinema_id'),
      ).toEqual([show.cinema_id]);
      await db('users').where({ id: manager.id }).update({ status: 'locked' });
      await db('cinema_default_prices')
        .where({ cinema_id: show.cinema_id })
        .update({ standard: 88000 });
      await seedCinemaDemo(db, randomUUID());
      expect(await db('users').where({ id: manager.id }).first()).toMatchObject(
        { status: 'locked', password_hash: manager.password_hash },
      );
      expect(
        await db('cinema_default_prices')
          .where({ cinema_id: show.cinema_id })
          .first(),
      ).toMatchObject({ standard: 88000 });
      expect((await ops()).showtime_id).toBe(show.showtime_id);
      expect(
        await db('price_rules')
          .where({ showtime_id: show.showtime_id, seat_type: 'standard' })
          .first(),
      ).toMatchObject({ price_vnd: 75000 });
    } finally {
      await db.destroy();
      try {
        await admin.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
      } finally {
        await admin.destroy();
      }
    }
  },
  40000,
);
