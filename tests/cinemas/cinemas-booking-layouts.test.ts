import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { SeatEventBus } from '../../services/core/src/modules/bookings/seat-stream';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  cinemaRoomSeatsResponseSchema,
  cinemaShowtimeLayoutResponseSchema,
  errorSchema,
} from '@skycinema/contracts';
import { createApp } from '../../services/core/src/app';
import {
  databaseUrl,
  demoCinemaId,
  demoRoomId,
  demoRoomPath,
  layoutPath,
  root,
  setupCinemasTestEnv,
} from './cinemas-test-env';

describe.skipIf(!databaseUrl)(
  'Cinemas booking layouts & network seed with PostgreSQL',
  () => {
    let env: Awaited<ReturnType<typeof setupCinemasTestEnv>>;
    let database: typeof env.database;
    let app: typeof env.app;
    let call: typeof env.call;
    let createCinema: typeof env.createCinema;

    beforeAll(async () => {
      env = await setupCinemasTestEnv();
      ({ database, app, call, createCinema } = env);
    }, 20_000);

    afterAll(async () => {
      await env?.teardown();
    });

    const networkSeed = '008_cinema_network.cjs';
    const networkId = (n: number) =>
      '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

    it('allows maintenance after completion but preserves historical seats and capacity', async () => {
      const trx = await database.transaction();
      try {
        await trx.seed.run({ specific: '002_bookings_showtimes.cjs' });
        const screening = await trx('showtimes')
          .where({ room_id: demoRoomId, status: 'completed' })
          .first();
        await trx('bookings')
          .where({ booking_code: 'SKC-SEED-ST01' })
          .update({ showtime_id: screening.id });
        const client = request(createApp({ database: trx }));
        const url = root + demoRoomPath + '/seats';
        const auth = 'Bearer ' + env.testToken;
        const {
          body: { data: before },
        } = await client.get(url).set('Authorization', auth).expect(200);
        expect(before).toMatchObject({ locked: false, maintenanceOnly: true });
        const seats = before.seats.map(
          ({ row, col, type }: { row: string; col: number; type: string }) => ({
            row,
            col,
            type,
            isAvailable: type !== 'couple',
          }),
        );
        const save = (items: object[], version = before.version) =>
          client
            .put(url)
            .set('Authorization', auth)
            .send({ version, seats: items });
        await save(seats.slice(1)).expect(409);
        await save([{ ...seats[0], type: 'vip' }, ...seats.slice(1)]).expect(
          409,
        );
        const {
          body: { data: after },
        } = await save(seats).expect(200);
        expect(after.sellableCapacity).toBe(before.capacity - 4);
        expect(after.seats.map((s: { id: string }) => s.id)).toEqual(
          before.seats.map((s: { id: string }) => s.id),
        );
        await save(seats).expect(409);
        await save(
          seats.map((s: object) => ({ ...s, isAvailable: true })),
          after.version,
        ).expect(200);
        const report = await trx('cinema_report_showtimes')
          .where({ showtime_id: screening.id })
          .first();
        expect(report.capacity_at_sale).toBe(screening.capacity_at_sale);
      } finally {
        await trx.rollback();
      }
    });
    it('skips fully unavailable rooms across seed runs and resumes after maintenance', async () => {
      const trx = await database.transaction();
      try {
        await trx('showtimes')
          .whereIn('id', [701, 702, 703].map(networkId))
          .del();
        await trx('seats')
          .where({ room_id: demoRoomId })
          .update({ is_available: false });
        await trx.seed.run();
        expect(
          await trx('showtimes').where({ room_id: demoRoomId }),
        ).toHaveLength(0);
        const blocked = networkId(502);
        const existing = () =>
          trx('showtimes')
            .where({ room_id: blocked })
            .orderBy('id')
            .select('id', 'capacity_at_sale');
        const before = await existing();
        expect(before.length).toBeGreaterThan(0);
        await trx('seats')
          .where({ room_id: blocked })
          .update({ is_available: false });
        await trx('seats')
          .where({ room_id: demoRoomId, code: 'C1-C2' })
          .update({ is_available: true });
        await trx.seed.run();
        expect(await existing()).toEqual(before);
        const resumed = await trx('showtimes')
          .where({ room_id: demoRoomId })
          .select('capacity_at_sale');
        expect(resumed.length).toBeGreaterThan(4);
        expect(resumed.every((row) => row.capacity_at_sale === 2)).toBe(true);
      } finally {
        await trx.rollback();
      }
    });

    it('adds tomorrow’s operations only once and keeps existing prices and maintenance', async () => {
      const trx = await database.transaction();
      const seed = () =>
        trx.seed.run({ specific: '010_showtime_operations_demo.cjs' });
      const room_id = networkId(506);
      try {
        await seed();
        await trx('cinema_default_prices')
          .where({ cinema_id: demoCinemaId })
          .update({ standard: 81000 });
        await trx('price_rules')
          .where({ showtime_id: networkId(706), seat_type: 'vip' })
          .update({ price_vnd: 110000 });
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(Date.now() + 2 * 86400000);
        await seed();
        await seed();
        const rows = await trx('showtimes')
          .where({ room_id })
          .orderBy('starts_at');
        expect(rows).toHaveLength(4);
        expect(rows.slice(2).map((s) => s.status)).toEqual([
          'draft',
          'on_sale',
        ]);
        expect(rows[3].capacity_at_sale).toBe(9);
        const price = async (showtime_id: string, seat_type: string) =>
          (await trx('price_rules').where({ showtime_id, seat_type }).first())
            .price_vnd;
        expect(await price(networkId(706), 'vip')).toBe(110000);
        expect(await price(rows[3].id, 'standard')).toBe(81000);
        await trx('seats').where({ room_id }).update({ is_available: false });
        vi.setSystemTime(Date.now() + 86400000);
        await seed();
        expect(await trx('showtimes').where({ room_id })).toHaveLength(4);
      } finally {
        vi.useRealTimers();
        await trx.rollback();
      }
    });
    it('runs the manager demo and shares the same sellable seats with bookings and reporting', async () => {
      const trx = await database.transaction();
      try {
        const demo = createApp({ database: trx });
        await trx.seed.run({ specific: '007_combos.cjs' });
        const seed = () =>
          trx.seed.run({ specific: '010_showtime_operations_demo.cjs' });
        await seed();
        const login = async () => {
          const res = await request(demo)
            .post('/api/v1/auth/login')
            .send({
              email: 'manager@skycinema.demo',
              password: 'SkyCinema@2026',
            })
            .expect(200);
          return 'Bearer ' + res.body.data.accessToken;
        };
        let token = await login();
        const managerRoom = await request(demo)
          .get(
            root + '/' + demoCinemaId + '/rooms/' + networkId(506) + '/seats',
          )
          .set('Authorization', token)
          .expect(200);
        expect(managerRoom.body.data).toMatchObject({
          capacity: 10,
          sellableCapacity: 9,
          locked: true,
        });

        const show = '/api/v1/showtimes/' + networkId(705);
        const guest = request.agent(demo);
        const layout = await guest.get(show + '/seat-layout').expect(200);
        expect(layout.body.data.seats).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              code: 'A2',
              id: networkId(622),
              isAvailable: false,
            }),
            expect.objectContaining({ code: 'A1', priceVnd: 75_000 }),
            expect.objectContaining({ code: 'B1', priceVnd: 95_000 }),
            expect.objectContaining({
              code: 'C1-C2',
              seatCount: 2,
              priceVnd: 190_000,
            }),
          ]),
        );
        const combos = await guest
          .get('/api/v1/combos')
          .query({ cinemaId: demoCinemaId })
          .expect(200);
        expect(combos.body.data).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ code: 'SOLO', priceVnd: 65_000 }),
            expect.objectContaining({ code: 'DUO', priceVnd: 95_000 }),
          ]),
        );
        const map = await guest.get(show + '/seats').expect(200);
        expect(map.body.data.seats).toContainEqual(
          expect.objectContaining({
            id: networkId(622),
            status: 'unavailable',
          }),
        );
        const refused = await guest
          .post(show + '/holds')
          .send({ seatIds: [networkId(621), networkId(622)] })
          .expect(409);
        expect(refused.body.error.code).toBe('SEAT_UNAVAILABLE');
        await guest
          .post(show + '/holds')
          .send({ seatIds: [networkId(621)] })
          .expect(201);

        const change = (status: string) =>
          request(demo)
            .patch('/api/v1/admin/showtimes/' + networkId(706))
            .set('Authorization', token)
            .send({ status });
        const opened = await change('on_sale').expect(200);
        const early = await change('started').expect(409);
        expect(early.body.error.code).toBe('TOO_EARLY');

        // Keep real PostgreSQL and authentication, advance only the application's clock.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(opened.body.data.startsAtIso));
        token = await login();
        await change('started').expect(200);
        vi.setSystemTime(new Date(opened.body.data.endsAtIso));
        token = await login();
        await change('completed').expect(200);
        vi.useRealTimers();
        await seed();
        const rows = await trx('cinema_report_showtimes')
          .where({ room_id: networkId(506), cinema_id: demoCinemaId })
          .select('showtime_id', 'status', 'capacity_at_sale')
          .orderBy('showtime_id');
        expect(rows).toEqual([
          {
            showtime_id: networkId(705),
            status: 'on_sale',
            capacity_at_sale: 9,
          },
          {
            showtime_id: networkId(706),
            status: 'completed',
            capacity_at_sale: 9,
          },
        ]);
      } finally {
        vi.useRealTimers();
        await trx.rollback();
      }
    });

    describe('canonical showtime seat layout for bookings', () => {
      const seededShowtime = '00000000-0000-4000-8000-000000000704';
      const movieId = '00000000-0000-4000-8000-000000000301';

      beforeAll(async () => {
        await database.seed.run({ specific: '006_showtimes_booking_demo.cjs' });
      });

      async function getLayout() {
        const response = await request(app)
          .get(layoutPath(seededShowtime))
          .expect(200);
        return cinemaShowtimeLayoutResponseSchema.parse(response.body).data;
      }

      async function expectNoLayout(showtimeId: string) {
        const response = await request(app)
          .get(layoutPath(showtimeId))
          .expect(404);
        expect(errorSchema.parse(response.body).error.code).toBe(
          'SHOWTIME_NOT_FOUND',
        );
      }

      it('resizes future sales and protects held and booked seats', async () => {
        const trx = await database.transaction();
        try {
          const seatEventBus = new SeatEventBus();
          const onLayout = vi.fn();
          seatEventBus.subscribe(seededShowtime, (e) => {
            if (!e.changedSeats.length) onLayout(e.showtimeId);
          });
          const guest = request.agent(
            createApp({ database: trx, seatEventBus }),
          );
          const url = root + demoRoomPath + '/seats';
          const auth = 'Bearer ' + env.testToken;
          const {
            body: { data: layout },
          } = await guest.get(url).set('Authorization', auth).expect(200);
          const { seats } = cinemaRoomSeatsResponseSchema.parse({
            data: layout,
          }).data;
          const heldSeat = seats.find((s) => s.isAvailable)!;
          const hold = await guest
            .post('/api/v1/showtimes/' + seededShowtime + '/holds')
            .send({ seatIds: [heldSeat.id] })
            .expect(201);
          const save = (protect: boolean) =>
            guest
              .put(url)
              .set('Authorization', auth)
              .send({
                version: layout.version,
                confirmPublishedChanges: true,
                seats: [
                  ...seats.map(({ id, row, col, type, isAvailable }) => ({
                    row,
                    col,
                    type,
                    isAvailable:
                      protect && heldSeat.id === id ? false : isAvailable,
                  })),
                  { row: 'Z', col: 1, type: 'standard' },
                ],
              });
          await save(true).expect(409);
          await guest
            .post('/api/v1/bookings')
            .send({
              holdId: hold.body.data.holdId,
              customerName: 'An Nguyễn',
              customerEmail: 'an@example.com',
              customerPhone: '0901234567',
              combos: [],
            })
            .expect(201);
          await save(true).expect(409);
          expect(onLayout).not.toHaveBeenCalled();
          const changed = await save(false).expect(200);
          expect(onLayout).toHaveBeenCalledExactlyOnceWith(seededShowtime);
          expect(changed.body.data.capacity).toBe(layout.capacity + 1);
          expect(
            await trx('cinema_report_showtimes')
              .where({ showtime_id: seededShowtime })
              .first('capacity_at_sale'),
          ).toEqual({ capacity_at_sale: layout.sellableCapacity + 1 });
          const applyMaintenance = (version: number, available: boolean) =>
            guest
              .put(url)
              .set('Authorization', auth)
              .send({
                version,
                confirmPublishedChanges: true,
                seats: [
                  ...seats.map(({ row, col, type, isAvailable }) => ({
                    row,
                    col,
                    type,
                    isAvailable,
                  })),
                  {
                    row: 'Z',
                    col: 1,
                    type: 'standard',
                    isAvailable: available,
                  },
                ],
              });
          const closed = await applyMaintenance(
            changed.body.data.version,
            false,
          ).expect(200);
          expect(onLayout).toHaveBeenCalledTimes(2);
          await applyMaintenance(closed.body.data.version, false).expect(200);
          expect(onLayout).toHaveBeenCalledTimes(2);
          expect(closed.body.data.sellableCapacity).toBe(
            layout.sellableCapacity,
          );
          const live = await guest
            .get('/api/v1/showtimes/' + seededShowtime + '/seats')
            .expect(200);
          expect(live.body.data.seats).toContainEqual(
            expect.objectContaining({ code: 'Z1', status: 'unavailable' }),
          );
          const restored = await applyMaintenance(
            closed.body.data.version,
            true,
          ).expect(200);
          expect(restored.body.data.sellableCapacity).toBe(
            layout.sellableCapacity + 1,
          );
        } finally {
          await trx.rollback();
        }
      });
      it('returns the booking payload without an admin token, using the physical seat UUIDs', async () => {
        const data = await getLayout();
        expect(data).toMatchObject({
          showtimeId: seededShowtime,
          movieId,
          movieTitle: 'Hexed: Thế Giới Phép Thuật',
          cinemaId: demoCinemaId,
          formatLabel: '2D',
          rows: ['A', 'B', 'C'],
        });
        expect(Date.parse(data.startsAtIso)).toBeGreaterThan(Date.now());

        const { data: room } = cinemaRoomSeatsResponseSchema.parse(
          (await call('get', `${demoRoomPath}/seats`).expect(200)).body,
        );
        expect(data.seats).toMatchObject(room.seats);
        const couple = room.seats.find((seat) => seat.type === 'couple');
        expect(couple).toBeDefined();
        expect(data.seats.find((seat) => seat.id === couple?.id)).toMatchObject(
          {
            pairId: couple?.id,
            seatCount: 2,
            priceVnd: 210_000,
          },
        );
      });

      it('prices only active combos at the booked cinema and snapshots the price', async () => {
        const guest = request.agent(app);
        const { seats } = await getLayout();
        const held = await guest
          .post('/api/v1/showtimes/' + seededShowtime + '/holds')
          .send({ seatIds: [seats[0].id] })
          .expect(201);
        const other = await createCinema('OTHER-COMBO');
        const [foreign, disabled, local] = await database('combos')
          .insert(
            [other.id, demoCinemaId, demoCinemaId].map((cinema_id, i) => ({
              cinema_id,
              code: 'ORDER-' + i,
              name: 'Combo ' + i,
              price_vnd: 60000,
              is_active: i !== 1,
            })),
          )
          .returning('id');
        function order(comboId: string, quantity = 1) {
          return guest.post('/api/v1/bookings').send({
            holdId: held.body.data.holdId,
            customerName: 'Nguyễn An',
            customerEmail: 'an@example.com',
            customerPhone: '0901234567',
            combos: [
              { comboId, quantity },
              { comboId, quantity: 1 },
            ],
          });
        }
        for (const id of ['combo-solo', foreign.id, disabled.id, randomUUID()])
          await order(id).expect(400);
        await order(local.id, 10).expect(400);
        await database('combos')
          .where({ id: local.id })
          .update({ price_vnd: 65000 });
        const created = await order(local.id).expect(201);
        expect(created.body.data).toMatchObject({
          totalVnd: seats[0].priceVnd + 130000,
          combos: [{ quantity: 2, unitPriceVnd: 65000 }],
        });
        await database('combos')
          .where({ id: local.id })
          .update({ price_vnd: 90000 });
        const saved = await guest
          .get('/api/v1/bookings/' + created.body.data.id)
          .expect(200);
        expect(saved.body.data.combosSubtotalVnd).toBe(130000);
      });

      it('preserves edited showtime prices on repeated seed runs', async () => {
        const price = { showtime_id: seededShowtime, seat_type: 'vip' };
        await database('price_rules')
          .where(price)
          .update({ price_vnd: 97_000 });
        await database.seed.run({ specific: '006_showtimes_booking_demo.cjs' });
        const data = await getLayout();
        expect(data.seats.find((seat) => seat.type === 'vip')?.priceVnd).toBe(
          97_000,
        );
      });

      it('keeps completed, past and unknown showtimes out of the booking feed', async () => {
        const [pastShowtime] = await database('showtimes')
          .insert({
            room_id: demoRoomId,
            movie_id: movieId,
            format: '2D',
            status: 'on_sale',
            starts_at: '2026-11-05T10:00:00+07:00',
            ends_at: '2026-11-05T12:00:00+07:00',
          })
          .returning('id');
        const prices = await database('price_rules')
          .where({ showtime_id: seededShowtime })
          .select('seat_type', 'price_vnd');
        await database('price_rules').insert(
          prices.map((price) => ({ ...price, showtime_id: pastShowtime.id })),
        );
        await expectNoLayout('00000000-0000-4000-8000-000000000701');
        await expectNoLayout(pastShowtime.id);
        await expectNoLayout(randomUUID());
      });

      it('hides an inactive cinema and shows the layout when it reopens', async () => {
        const cinema = database('cinemas').where({ id: demoCinemaId });
        await cinema.clone().update({ is_active: false });
        try {
          await expectNoLayout(seededShowtime);
        } finally {
          await cinema.update({ is_active: true });
        }
        await getLayout();
      });

      it('requires configured prices for all offered seat types', async () => {
        await database('price_rules')
          .where({ showtime_id: seededShowtime, seat_type: 'couple' })
          .del();
        await expectNoLayout(seededShowtime);
      });
    });

    it('rejects a reused cinema UUID before adding combos or screenings', async () => {
      const trx = await database.transaction();
      try {
        await trx('cinemas').insert({
          id: networkId(402),
          code: 'DEMO-THU-DUC',
          name: 'Other cinema',
          address: 'Test',
        });
        await expect(trx.seed.run({ specific: networkSeed })).rejects.toThrow(
          /Cinema seed conflict.*SKY-DN/,
        );
        expect(
          await trx('combos').where({ cinema_id: networkId(402) }),
        ).toHaveLength(0);
        expect(
          await trx('rooms').where({ cinema_id: networkId(402) }),
        ).toHaveLength(0);
      } finally {
        await trx.rollback();
      }
    });

    it('rolls back the network seed when a room belongs to a different cinema', async () => {
      const trx = await database.transaction();
      try {
        await trx('rooms').insert({
          id: networkId(504),
          cinema_id: demoCinemaId,
          code: 'OTHER-504',
          name: 'Other room',
        });
        await expect(trx.seed.run({ specific: networkSeed })).rejects.toThrow(
          /Room seed conflict.*SKY-HN/,
        );
        expect(
          await trx('cinemas').whereIn('id', [networkId(402), networkId(403)]),
        ).toHaveLength(0);
        expect(
          await trx('showtimes').whereIn('room_id', [
            networkId(502),
            networkId(504),
          ]),
        ).toHaveLength(0);
      } finally {
        await trx.rollback();
      }
    });

    it('seeds three upcoming days across two additional cinemas without replacing edited prices', async () => {
      const run = () => database.seed.run({ specific: networkSeed });
      const rooms = database('rooms')
        .whereIn('cinema_id', [
          '00000000-0000-4000-8000-000000000402',
          '00000000-0000-4000-8000-000000000403',
        ])
        .select('id');
      const schedule = database('showtimes')
        .whereIn('room_id', rooms)
        .orderBy('id');
      await run();
      const first = await schedule.clone();
      expect(first).toHaveLength(24);
      for (const [cinema, code, roomIds, solo, duo] of [
        [402, 'SKY-DN', [502, 503], 60000, 90000],
        [403, 'SKY-HN', [504, 505], 65000, 95000],
      ] as const) {
        const cinema_id = networkId(cinema);
        expect(
          await database('cinemas').where({ id: cinema_id }).first('code'),
        ).toEqual({ code });
        expect(
          await database('rooms')
            .where({ cinema_id })
            .orderBy('id')
            .pluck('id'),
        ).toEqual(roomIds.map(networkId));
        expect(
          await database('combos')
            .where({ cinema_id })
            .orderBy('code')
            .select('code', 'price_vnd'),
        ).toEqual([
          { code: 'DUO', price_vnd: duo },
          { code: 'SOLO', price_vnd: solo },
        ]);
        for (const room of roomIds)
          expect(
            first.filter((s) => s.room_id === networkId(room)),
          ).toHaveLength(6);
      }
      expect(new Set(first.map((s) => s.room_id)).size).toBe(4);
      expect(new Set(first.map((s) => s.format)).size).toBe(3);
      expect(
        first.every(
          (s) => s.capacity_at_sale === 48 && s.starts_at > new Date(),
        ),
      ).toBe(true);
      const price = database('price_rules').where({
        showtime_id: first[0].id,
        seat_type: 'vip',
      });
      await price.clone().update({ price_vnd: 123000 });
      await run();
      expect(await schedule.clone()).toEqual(first);
      expect((await price.first()).price_vnd).toBe(123000);
      const result = await request(app)
        .get(layoutPath(first[0].id))
        .expect(200);
      expect(result.body.data.seats).toHaveLength(44);
      expect(result.body.data.seats[4]).toMatchObject({ code: 'A5', col: 6 });
    });

    it('keeps each screening, price sheet and combo at the right cinema across full seed runs', async () => {
      const trx = await database.transaction();
      try {
        const [files] = await trx.seed.run();
        // The movie seed is supplied by the movies PR and runs after the cinema network.
        const shared = files.some((file) =>
          file.endsWith('009_shared_showtimes_demo.cjs'),
        );
        const tomorrow = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Ho_Chi_Minh',
        }).format(Date.now() + 86400000);
        const start = new Date(tomorrow + 'T00:00:00+07:00');
        const schedule = () =>
          trx('showtimes as s')
            .join('rooms as r', 'r.id', 's.room_id')
            .whereIn('r.id', [502, 503, 504, 505].map(networkId))
            .where('s.starts_at', '>=', start)
            .where('s.starts_at', '<', new Date(start.getTime() + 86400000))
            .orderBy(['r.id', 's.starts_at'])
            .select(
              's.id',
              's.room_id',
              'r.cinema_id',
              trx.raw(
                "to_char(s.starts_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI') as slot",
              ),
            );
        const rows = await schedule();
        for (const room of [502, 503, 504, 505]) {
          const screenings = rows.filter(
            (row) => row.room_id === networkId(room),
          );
          expect(screenings.map((row) => row.slot)).toEqual(
            shared
              ? ['08:00', '10:00', '14:00', '17:15', '19:30', '22:15']
              : ['10:00', '19:30'],
          );
          expect(
            screenings.every(
              (row) => row.cinema_id === networkId(room < 504 ? 402 : 403),
            ),
          ).toBe(true);
        }
        const prices = await trx('price_rules').whereIn(
          'showtime_id',
          rows.map((row) => row.id),
        );
        expect(prices).toHaveLength(rows.length * 3);
        const combos = () =>
          trx('combos')
            .whereIn('cinema_id', [networkId(402), networkId(403)])
            .orderBy('id')
            .select('id', 'cinema_id', 'code', 'price_vnd');
        const solo = { cinema_id: networkId(402), code: 'SOLO' };
        await trx('combos').where(solo).update({ price_vnd: 62000 });
        const before = await combos();
        expect(before).toHaveLength(4);
        await trx.seed.run();
        expect(await schedule()).toEqual(rows);
        expect(await combos()).toEqual(before);
      } finally {
        await trx.rollback();
      }
    });

    it('books a seat and local combo from the filtered IMAX schedule', async () => {
      await database.seed.run({ specific: networkSeed });
      const date = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(Date.now() + 86400000);
      const guest = request.agent(app);
      const shows = await guest
        .get('/api/v1/showtimes')
        .query({
          date,
          format: 'IMAX',
          fromTime: '19:30',
          toTime: '20:00',
        })
        .expect(200);
      expect(shows.body.data.length).toBeGreaterThan(0);
      const [show] = shows.body.data;
      const haiChau = networkId(402);
      const cauGiay = networkId(403);
      const { cinemaId } = show;
      expect([haiChau, cauGiay]).toContain(cinemaId);
      const soloPrice = cinemaId === haiChau ? 60000 : 65000;
      expect(new Date(show.startsAtIso)).toEqual(
        new Date(date + 'T19:30:00+07:00'),
      );
      const layout = await guest.get(layoutPath(show.id)).expect(200);
      expect(layout.body.data.cinemaId).toBe(cinemaId);
      expect(layout.body.data.seats).toHaveLength(44);
      const seat = layout.body.data.seats[0];
      expect(seat).toMatchObject({ code: 'A1', priceVnd: 110000 });
      const seats = await guest
        .get('/api/v1/showtimes/' + show.id + '/seats')
        .expect(200);
      expect(seats.body.data.seats).toContainEqual(
        expect.objectContaining({ id: seat.id, priceVnd: 110000 }),
      );
      const feed = await guest
        .get('/api/v1/combos')
        .query({ cinemaId })
        .expect(200);
      expect(feed.body.data).toHaveLength(2);
      const solo = feed.body.data.find(
        (item: { code: string }) => item.code === 'SOLO',
      );
      expect(solo).toMatchObject({ cinemaId, priceVnd: soloPrice });
      const held = await guest
        .post('/api/v1/showtimes/' + show.id + '/holds')
        .send({ seatIds: [seat.id] })
        .expect(201);
      const foreign = await database('combos')
        .where({
          cinema_id: cinemaId === haiChau ? cauGiay : haiChau,
          code: 'SOLO',
        })
        .first('id');
      const order = (comboId: string) =>
        guest.post('/api/v1/bookings').send({
          holdId: held.body.data.holdId,
          customerName: 'Nguyễn An',
          customerEmail: 'an@example.com',
          customerPhone: '0901234567',
          combos: [{ comboId, quantity: 1 }],
        });
      await order(foreign.id).expect(400);
      const booking = await order(solo.id).expect(201);
      expect(booking.body.data).toMatchObject({
        totalVnd: 110000 + soloPrice,
        combosSubtotalVnd: soloPrice,
      });
    });
  },
);
