import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import express from 'express';
import request from 'supertest';
import { WebSocket } from 'ws';
import type { Knex } from 'knex';
import { reapExpiredHoldsAndBookings } from '../services/core/src/modules/bookings/hold-reaper-worker';
import { SeatHoldService } from '../services/core/src/modules/bookings/seat-hold.service';
import { createBookingsRouter } from '../services/core/src/modules/bookings/bookings.router';
import type { BookingsService } from '../services/core/src/modules/bookings/bookings.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SeatEventBus,
  type SeatDeltaEvent,
} from '../services/core/src/modules/bookings/seat-stream';
import { createSeatWebSocketAdapter } from '../services/core/src/modules/bookings/seat-websocket';

describe('public seat WebSocket transport', () => {
  let server: Server;
  let bus: SeatEventBus;
  let adapter: ReturnType<typeof createSeatWebSocketAdapter>;
  let base: string;
  const clients: WebSocket[] = [];
  const origin = 'http://localhost:5173';

  beforeEach(async () => {
    server = createServer();
    bus = new SeatEventBus();
    adapter = createSeatWebSocketAdapter(server, bus, origin);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No port');
    base = `ws://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) client.terminate();
    adapter.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  function connect(path: string, requestOrigin = origin) {
    const client = new WebSocket(`${base}${path}`, { origin: requestOrigin });
    clients.push(client);
    return client;
  }

  it.each([
    ['/api/v1/showtimes/show-1/seats/stream', 'https://untrusted.example'],
    ['/api/v1/showtimes/%ZZ/seats/stream', origin],
    ['/api/v1/showtimes/%2F/seats/stream', origin],
    ['/api/v1/showtimes//seats/stream', origin],
    ['/other', origin],
  ])(
    'rejects invalid upgrade %s with origin %s',
    async (path, requestOrigin) => {
      const client = connect(path, requestOrigin);
      const [error] = await once(client, 'error');
      expect(error).toBeInstanceOf(Error);
    },
  );

  it('accepts allowed origins configured with a trailing slash', async () => {
    const slashServer = createServer();
    const slashAdapter = createSeatWebSocketAdapter(
      slashServer,
      new SeatEventBus(),
      `${origin}/`,
    );
    slashServer.listen(0, '127.0.0.1');
    await once(slashServer, 'listening');
    const address = slashServer.address();
    if (!address || typeof address === 'string') throw new Error('No port');
    const client = new WebSocket(
      `ws://127.0.0.1:${address.port}/api/v1/showtimes/show-1/seats/stream`,
      { origin },
    );
    clients.push(client);
    const [heartbeat] = await once(client, 'message');
    expect(JSON.parse(String(heartbeat)).type).toBe('heartbeat');
    client.terminate();
    slashAdapter.close();
    await new Promise<void>((resolve) => slashServer.close(() => resolve()));
  });

  it('scopes deltas, strips private fields, ignores commands and unsubscribes on close', async () => {
    const subscribe = vi.spyOn(bus, 'subscribe');
    const client = connect('/api/v1/showtimes/show-1/seats/stream');
    const [heartbeat] = await once(client, 'message');
    expect(JSON.parse(String(heartbeat)).type).toBe('heartbeat');
    client.send(JSON.stringify({ type: 'subscribe', showtimeId: 'show-2' }));
    await bus.publish({
      showtimeId: 'show-2',
      changedSeats: [],
      serverNowIso: new Date().toISOString(),
    });
    const message = once(client, 'message');
    await bus.publish({
      showtimeId: 'show-1',
      serverNowIso: '2026-12-22T00:00:00.000Z',
      customerEmail: 'private@example.com',
      changedSeats: [{ seatId: 'A1', status: 'sold', holdOwner: 'private' }],
    } as SeatDeltaEvent);
    const [data] = await message;
    expect(JSON.parse(String(data))).toEqual({
      type: 'seat_delta',
      showtimeId: 'show-1',
      serverNowIso: '2026-12-22T00:00:00.000Z',
      changedSeats: [{ seatId: 'A1', status: 'sold' }],
    });
    client.close();
    await once(client, 'close');
    // Cleanup is idempotent, including a late error after close.
    const unsubscribe = subscribe.mock.results[0].value;
    expect(() => unsubscribe()).not.toThrow();
    expect(subscribe).toHaveBeenCalledWith('show-1', expect.any(Function));
  });

  it('closes client connections that exceed maxPayload', async () => {
    const client = connect('/api/v1/showtimes/show-1/seats/stream');
    await once(client, 'message');
    const closePromise = once(client, 'close');
    client.send('x'.repeat(5000));
    const [code] = await closePromise;
    expect(code).toBe(1009);
  });
});

describe('SeatEventBus transport fallback', () => {
  it('emits locally when PG listener drops after startListening', async () => {
    const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
    const client = {
      on: vi.fn((event: string, cb: (...args: unknown[]) => void) => {
        const list = listeners.get(event) ?? [];
        list.push(cb);
        listeners.set(event, list);
      }),
      removeListener: vi.fn(),
      query: vi.fn().mockResolvedValue(undefined),
    };
    const db = {
      client: {
        acquireConnection: vi.fn().mockResolvedValue(client),
        releaseConnection: vi.fn().mockResolvedValue(undefined),
      },
      raw: vi.fn().mockResolvedValue(undefined),
    } as unknown as Knex;
    const bus = new SeatEventBus(db);
    await bus.startListening();

    // Simulate PostgreSQL listener connection drop
    for (const cb of listeners.get('end') ?? []) cb();

    const received: SeatDeltaEvent[] = [];
    bus.subscribe('show-1', (event) => received.push(event));
    await bus.publish({
      showtimeId: 'show-1',
      changedSeats: [{ seatId: 'A1', status: 'available' }],
      serverNowIso: '2026-12-22T00:00:00.000Z',
    });

    expect(received).toHaveLength(1);
    expect(received[0]?.changedSeats).toEqual([
      { seatId: 'A1', status: 'available' },
    ]);
  });
});

describe('seat stream HTTP route', () => {
  it('no longer serves text/event-stream for plain GET requests', async () => {
    const app = express();
    app.use('/api/v1', createBookingsRouter({} as unknown as BookingsService));
    const res = await request(app).get('/api/v1/showtimes/show-1/seats/stream');
    expect(res.status).toBe(404);
    expect(res.headers['content-type'] ?? '').not.toContain(
      'text/event-stream',
    );
  });
});

describe('seat hold events', () => {
  it('publishes released old seats as available together with newly held seats', async () => {
    const seat = (id: string) => ({
      id,
      code: id,
      type: 'standard',
      seatCount: 1,
      priceVnd: 90_000,
      isAvailable: true,
    });
    const startsAtIso = new Date(Date.now() + 86_400_000).toISOString();
    const repository = {
      createOrReplaceHoldAtomic: vi.fn().mockResolvedValue({
        holdId: 'hold-2',
        showtimeId: 'show-1',
        seatIds: ['B2'],
        seatCodes: ['B2'],
        expiresAt: new Date(),
        serverNow: new Date('2026-12-22T00:00:00Z'),
        subtotalVnd: 90_000,
        releasedSeatIds: ['A1'],
      }),
    };
    const layoutProvider = {
      getShowtimeLayout: vi.fn().mockResolvedValue({
        layout: { startsAtIso, seats: [seat('A1'), seat('B2')] },
        source: 'cinemas_api',
      }),
    };
    const bus = new SeatEventBus();
    const publish = vi.spyOn(bus, 'publish').mockResolvedValue();
    const service = new SeatHoldService(
      repository as never,
      layoutProvider as never,
      bus,
    );
    await service.holdSeats('show-1', ['B2'], {
      holderType: 'guest',
      guestSessionHash: 'g',
    } as never);
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        showtimeId: 'show-1',
        changedSeats: [
          { seatId: 'A1', status: 'available' },
          { seatId: 'B2', status: 'held_by_other' },
        ],
      }),
    );
  });
});

describe('hold reaper publication', () => {
  it.each([false, true])(
    'publishes only after a successful commit (rollback=%s)',
    async (rollback) => {
      const bus = new SeatEventBus();
      const publish = vi.spyOn(bus, 'publish');
      let committed = false;
      publish.mockImplementation(async () => {
        expect(committed).toBe(true);
      });
      const query = {
        whereIn: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        returning: vi
          .fn()
          .mockResolvedValue([{ showtime_id: 'show-1', seat_id: 'A1' }]),
      };
      const trx = Object.assign(
        vi.fn(() => query),
        {
          raw: vi
            .fn()
            .mockResolvedValueOnce({
              rows: [{ server_now: new Date('2026-12-22T00:00:00Z') }],
            })
            .mockResolvedValueOnce({
              rows: [{ id: 'hold-1', showtime_id: 'show-1' }],
            })
            .mockResolvedValueOnce({ rows: [] }),
        },
      );
      const database = {
        transaction: async (
          callback: (transaction: unknown) => Promise<unknown>,
        ) => {
          const result = await callback(trx);
          expect(publish).not.toHaveBeenCalled();
          if (rollback) throw new Error('commit failed');
          committed = true;
          return result;
        },
      } as unknown as Knex;
      const reaping = reapExpiredHoldsAndBookings({
        database,
        seatEventBus: bus,
      });
      if (rollback) {
        await expect(reaping).rejects.toThrow('commit failed');
        expect(publish).not.toHaveBeenCalled();
      } else {
        await expect(reaping).resolves.toEqual({
          expiredHolds: 1,
          expiredBookings: 0,
        });
        expect(publish).toHaveBeenCalledWith({
          showtimeId: 'show-1',
          changedSeats: [{ seatId: 'A1', status: 'available' }],
          serverNowIso: '2026-12-22T00:00:00.000Z',
        });
      }
    },
  );
});
