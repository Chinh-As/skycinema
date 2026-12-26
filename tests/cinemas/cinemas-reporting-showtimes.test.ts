import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  databaseUrl,
  demoCinemaId,
  demoRoomId,
  setupCinemasTestEnv,
} from './cinemas-test-env';

describe.skipIf(!databaseUrl)(
  'Cinemas reporting showtimes with PostgreSQL',
  () => {
    let env: Awaited<ReturnType<typeof setupCinemasTestEnv>>;
    let database: typeof env.database;
    let createRoom: typeof env.createRoom;

    beforeAll(async () => {
      env = await setupCinemasTestEnv();
      ({ database, createRoom } = env);
    }, 20_000);

    afterAll(async () => {
      await env?.teardown();
    });

    describe('showtime data for reporting', () => {
      const seededShowtime = '00000000-0000-4000-8000-000000000701';
      const movieId = '00000000-0000-4000-8000-000000000301';
      const slot = {
        movie_id: movieId,
        room_id: demoRoomId,
        starts_at: '2026-12-10T10:00:00+07:00',
        ends_at: '2026-12-10T12:00:00+07:00',
        format: '2D',
      };

      it('joins each seeded showtime to its cinema, room, movie and capacity', async () => {
        const showtimes = await database('cinema_report_showtimes')
          .where({ cinema_id: demoCinemaId, status: 'completed' })
          .orderBy('starts_at');
        expect(showtimes).toHaveLength(3);
        expect(showtimes[0]).toMatchObject({
          showtime_id: seededShowtime,
          movie_id: movieId,
          movie_title: 'Hexed: Thế Giới Phép Thuật',
          cinema_id: demoCinemaId,
          cinema_code: 'DEMO-CINEMA',
          room_id: demoRoomId,
          room_code: 'ROOM-01',
          starts_at: new Date('2026-12-05T14:00:00+07:00'),
          status: 'completed',
          capacity_at_sale: 10,
        });
        await database.seed.run({
          specific: '005_showtimes_reporting_demo.cjs',
        });
        expect(
          await database('cinema_report_showtimes')
            .where({ cinema_id: demoCinemaId, status: 'completed' })
            .orderBy('starts_at'),
        ).toEqual(showtimes);
      });

      it('captures the seat count when opening sales, including both places of a couple', async () => {
        const room = await createRoom(demoCinemaId, 'REPORT-SNAPSHOT');
        await database('seats').insert([
          {
            room_id: room.id,
            code: 'A1',
            row_label: 'A',
            column_number: 1,
            seat_type: 'standard',
          },
          {
            room_id: room.id,
            code: 'B1-B2',
            row_label: 'B',
            column_number: 1,
            seat_type: 'couple',
          },
        ]);
        const [draft] = await database('showtimes')
          .insert({ ...slot, room_id: room.id, capacity_at_sale: 500 })
          .returning(['id', 'capacity_at_sale']);
        expect(draft.capacity_at_sale).toBeNull();

        await database('showtimes')
          .where({ id: draft.id })
          .update({ status: 'on_sale', capacity_at_sale: 500 });
        await database('seats').insert({
          room_id: room.id,
          code: 'A2',
          row_label: 'A',
          column_number: 2,
          seat_type: 'vip',
        });

        const historical = await database('cinema_report_showtimes')
          .where({ showtime_id: draft.id })
          .first();
        expect(historical.capacity_at_sale).toBe(3);

        const [later] = await database('showtimes')
          .insert({
            ...slot,
            room_id: room.id,
            starts_at: slot.ends_at,
            ends_at: '2026-12-10T14:00:00+07:00',
            status: 'on_sale',
          })
          .returning('capacity_at_sale');
        expect(later.capacity_at_sale).toBe(4);
      });

      it('preserves capacity and showtime identity after opening sales', async () => {
        await expect(
          database('showtimes')
            .where({ id: seededShowtime })
            .update({ capacity_at_sale: 100 }),
        ).rejects.toMatchObject({
          code: '23514',
          constraint: 'showtimes_frozen_at_sale',
        });
        await expect(
          database('showtimes')
            .where({ id: seededShowtime })
            .update({ movie_id: randomUUID() }),
        ).rejects.toMatchObject({
          code: '23514',
          constraint: 'showtimes_frozen_at_sale',
        });
      });

      it('requires a real film and room', async () => {
        await expect(
          database('showtimes').insert({ ...slot, movie_id: randomUUID() }),
        ).rejects.toMatchObject({ code: '23503' });
        await expect(
          database('showtimes').insert({ ...slot, room_id: randomUUID() }),
        ).rejects.toMatchObject({ code: '23503' });
      });

      it('rejects opening sales without sellable seats or an active room', async () => {
        const room = await createRoom(demoCinemaId, 'REPORT-EMPTY');
        const showtime = { ...slot, room_id: room.id, status: 'on_sale' };
        await expect(
          database('showtimes').insert(showtime),
        ).rejects.toMatchObject({
          code: '23514',
          constraint: 'showtimes_status_capacity',
        });

        await database('rooms')
          .where({ id: room.id })
          .update({ is_active: false });
        await expect(
          database('showtimes').insert(showtime),
        ).rejects.toMatchObject({
          code: '23514',
          constraint: 'showtimes_active_room',
        });
      });

      it('prevents overlapping room schedules and reuses the time of a cancelled one', async () => {
        const [first] = await database('showtimes')
          .insert(slot)
          .returning('id');
        const overlapping = { ...slot, starts_at: '2026-12-10T11:00:00+07:00' };
        await expect(
          database('showtimes').insert(overlapping),
        ).rejects.toMatchObject({
          code: '23P01',
          constraint: 'showtimes_room_schedule',
        });

        await database('showtimes')
          .where({ id: first.id })
          .update({ status: 'cancelled' });
        await expect(
          database('showtimes').insert(overlapping).returning('status'),
        ).resolves.toEqual([{ status: 'draft' }]);
      });
    });
  },
);
