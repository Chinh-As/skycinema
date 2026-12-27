import { createServer, type Server } from 'node:http';
import { connect as netConnect } from 'node:net';
import { EventEmitter, once } from 'node:events';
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
import {
  createSeatWebSocketAdapter,
  type SeatWebSocketOptions,
} from '../services/core/src/modules/bookings/seat-websocket';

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
    const incidentMessage = once(client, 'message');
    await bus.publish({
      showtimeId: 'show-1',
      serverNowIso: '2026-12-22T00:00:01.000Z',
      changedSeats: [{ seatId: 'A1', status: 'unavailable' }],
    });
    expect(JSON.parse(String((await incidentMessage)[0])).changedSeats).toEqual(
      [{ seatId: 'A1', status: 'unavailable' }],
    );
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

describe('seat WebSocket hardening', () => {
  const origin = 'http://localhost:5173';
  const activeServers: Array<{
    server: Server;
    adapter: ReturnType<typeof createSeatWebSocketAdapter>;
  }> = [];
  const clients: WebSocket[] = [];

  afterEach(async () => {
    for (const client of clients.splice(0)) client.terminate();
    for (const { server, adapter } of activeServers.splice(0)) {
      adapter.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  async function start(
    options?: SeatWebSocketOptions,
    existingBus?: SeatEventBus,
  ) {
    const server = createServer();
    const bus = existingBus ?? new SeatEventBus();
    const adapter = createSeatWebSocketAdapter(
      server,
      bus,
      origin,
      undefined,
      options,
    );
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No port');
    activeServers.push({ server, adapter });
    return { base: `ws://127.0.0.1:${address.port}`, bus, adapter };
  }

  function connect(
    base: string,
    path = '/api/v1/showtimes/show-1/seats/stream',
  ) {
    const client = new WebSocket(`${base}${path}`, { origin });
    clients.push(client);
    return client;
  }

  async function expectRejected(client: WebSocket, expectedStatus: number) {
    const status = await new Promise<number>((resolve, reject) => {
      client.once('unexpected-response', (_req, res) => {
        resolve(res.statusCode ?? 0);
        res.resume();
      });
      client.once('error', reject);
    });
    expect(status).toBe(expectedStatus);
  }

  it('enforces maxTotalConnections and frees capacity when a client closes', async () => {
    const { base } = await start({ maxTotalConnections: 2 });
    const first = connect(base);
    const second = connect(base);
    await Promise.all([once(first, 'message'), once(second, 'message')]);
    await expectRejected(connect(base), 429);
    const closed = once(first, 'close');
    first.close();
    await closed;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const replacement = connect(base);
    const [heartbeat] = await once(replacement, 'message');
    expect(JSON.parse(String(heartbeat)).type).toBe('heartbeat');
  });

  it('enforces maxConnectionsPerIp and allows reconnect after close', async () => {
    const { base } = await start({ maxConnectionsPerIp: 1 });
    const first = connect(base);
    await once(first, 'message');
    await expectRejected(connect(base), 429);
    const closed = once(first, 'close');
    first.close();
    await closed;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const replacement = connect(base);
    const [heartbeat] = await once(replacement, 'message');
    expect(JSON.parse(String(heartbeat)).type).toBe('heartbeat');
  });

  it('rejects showtimes that fail verifyShowtimeExists and accepts existing ones', async () => {
    const verifyShowtimeExists = vi.fn(
      async (showtimeId: string) => showtimeId === 'show-1',
    );
    const { base } = await start({ verifyShowtimeExists });
    await expectRejected(
      connect(base, '/api/v1/showtimes/show-missing/seats/stream'),
      404,
    );
    expect(verifyShowtimeExists).toHaveBeenCalledWith('show-missing');
    const accepted = connect(base);
    const [heartbeat] = await once(accepted, 'message');
    expect(JSON.parse(String(heartbeat))).toMatchObject({
      type: 'heartbeat',
      showtimeId: 'show-1',
    });
  });

  it('rejects pending upgrade with 503 when adapter closes before verifyShowtimeExists resolves', async () => {
    let resolveVerify!: (exists: boolean) => void;
    let notifyVerifyStarted!: () => void;
    const verifyStarted = new Promise<void>((resolve) => {
      notifyVerifyStarted = resolve;
    });
    const verifyShowtimeExists = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveVerify = resolve;
          notifyVerifyStarted();
        }),
    );
    const { base, adapter } = await start({ verifyShowtimeExists });
    const client = connect(base);
    const rejectionPromise = expectRejected(client, 503);
    await verifyStarted;
    adapter.close();
    resolveVerify(true);
    await rejectionPromise;
  });

  it('aborts cleanly without error when socket is destroyed before verifyShowtimeExists resolves', async () => {
    let resolveVerify!: (exists: boolean) => void;
    let notifyVerifyStarted!: () => void;
    const verifyStarted = new Promise<void>((resolve) => {
      notifyVerifyStarted = resolve;
    });
    const verifyShowtimeExists = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveVerify = resolve;
          notifyVerifyStarted();
        }),
    );
    const { base } = await start({ verifyShowtimeExists });
    const port = Number(new URL(base).port);
    const rawSocket = netConnect(port, '127.0.0.1');
    await once(rawSocket, 'connect');
    rawSocket.write(
      'GET /api/v1/showtimes/show-1/seats/stream HTTP/1.1\r\n' +
        `Host: 127.0.0.1:${port}\r\n` +
        `Origin: ${origin}\r\n` +
        'Connection: Upgrade\r\n' +
        'Upgrade: websocket\r\n' +
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n' +
        'Sec-WebSocket-Version: 13\r\n\r\n',
    );
    await verifyStarted;
    rawSocket.destroy();
    await once(rawSocket, 'close');
    resolveVerify(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  it('closes and unsubscribes clients that exceed maxBufferedBytes', async () => {
    const bus = new SeatEventBus();
    const unsubscribe = vi.fn();
    const originalSubscribe = bus.subscribe.bind(bus);
    vi.spyOn(bus, 'subscribe').mockImplementation((showtimeId, listener) => {
      const off = originalSubscribe(showtimeId, listener);
      return () => {
        unsubscribe();
        off();
      };
    });
    const { base } = await start({ maxBufferedBytes: 10 }, bus);
    const client = connect(base);
    await once(client, 'message');
    const bufferedAmount = vi
      .spyOn(WebSocket.prototype, 'bufferedAmount', 'get')
      .mockReturnValue(100);
    try {
      const closed = once(client, 'close');
      await bus.publish({
        showtimeId: 'show-1',
        changedSeats: [{ seatId: 'A1', status: 'sold' }],
        serverNowIso: new Date().toISOString(),
      });
      const [code] = await closed;
      expect(code).toBe(1008);
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    } finally {
      bufferedAmount.mockRestore();
    }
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
    expect(db.client.releaseConnection).toHaveBeenCalledWith(client);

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
    await bus.stop();
  });

  it('releases PG connection and auto-reconnects after listener disconnect', async () => {
    const createListenerClient = () => {
      const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
      const client = {
        on: vi.fn((event: string, cb: (...args: unknown[]) => void) => {
          const list = listeners.get(event) ?? [];
          list.push(cb);
          listeners.set(event, list);
        }),
        removeListener: vi.fn(
          (event: string, cb: (...args: unknown[]) => void) => {
            const list = listeners.get(event) ?? [];
            listeners.set(
              event,
              list.filter((item) => item !== cb),
            );
          },
        ),
        query: vi.fn().mockResolvedValue(undefined),
      };
      return { client, listeners };
    };
    const first = createListenerClient();
    const second = createListenerClient();
    const acquireConnection = vi
      .fn()
      .mockResolvedValueOnce(first.client)
      .mockResolvedValueOnce(second.client);
    const releaseConnection = vi.fn().mockResolvedValue(undefined);
    const db = {
      client: { acquireConnection, releaseConnection },
      raw: vi.fn().mockResolvedValue(undefined),
    } as unknown as Knex;
    const onError = vi.fn();
    const bus = new SeatEventBus(db, undefined, {
      reconnectBaseDelayMs: 20,
      onError,
    });
    await bus.startListening();

    for (const cb of first.listeners.get('error') ?? []) {
      cb(new Error('listener dropped'));
    }
    expect(releaseConnection).toHaveBeenCalledWith(first.client);
    expect(onError).toHaveBeenCalledWith(
      expect.any(Error),
      'pg_listener_error',
    );

    await new Promise((resolve) => setTimeout(resolve, 70));
    expect(acquireConnection).toHaveBeenCalledTimes(2);
    expect(second.client.query).toHaveBeenCalledWith('LISTEN seat_events');

    await bus.stop();
    await new Promise((resolve) => setTimeout(resolve, 70));
    expect(acquireConnection).toHaveBeenCalledTimes(2);
    expect(releaseConnection).toHaveBeenCalledWith(second.client);
  });
});

describe('SeatEventBus Redis resilience', () => {
  function createMockRedisPair(overrides?: {
    connectPublisher?: () => Promise<void>;
    connectSubscriber?: () => Promise<void>;
    subscribe?: () => Promise<void>;
  }) {
    const subscriber = Object.assign(new EventEmitter(), {
      isReady: true,
      connect: vi.fn(overrides?.connectSubscriber ?? (() => Promise.resolve())),
      subscribe: vi.fn(overrides?.subscribe ?? (() => Promise.resolve())),
      quit: vi.fn().mockResolvedValue(undefined),
    });
    const publisher = Object.assign(new EventEmitter(), {
      isReady: true,
      connect: vi.fn(overrides?.connectPublisher ?? (() => Promise.resolve())),
      duplicate: vi.fn(() => subscriber),
      publish: vi.fn().mockResolvedValue(1),
      quit: vi.fn().mockResolvedValue(undefined),
    });
    return { publisher, subscriber };
  }

  it('forwards publisher and subscriber error events to onError', async () => {
    const { publisher, subscriber } = createMockRedisPair();
    const onError = vi.fn();
    const bus = new SeatEventBus(undefined, 'redis://localhost:6379', {
      onError,
      createRedisClient: () => publisher as never,
    });
    await bus.startListening();

    const pubErr = new Error('pub boom');
    const subErr = new Error('sub boom');
    publisher.emit('error', pubErr);
    subscriber.emit('error', subErr);

    expect(onError).toHaveBeenCalledWith(pubErr, 'redis_publisher_error');
    expect(onError).toHaveBeenCalledWith(subErr, 'redis_subscriber_error');
    await bus.stop();
  });

  it('quits both clients and stays stopped when stop() is called during connect or subscribe', async () => {
    let resolveConnect!: () => void;
    const pair1 = createMockRedisPair({
      connectSubscriber: () =>
        new Promise<void>((resolve) => {
          resolveConnect = resolve;
        }),
    });
    const bus1 = new SeatEventBus(undefined, 'redis://localhost:6379', {
      createRedisClient: () => pair1.publisher as never,
    });
    const start1 = bus1.startListening();
    await bus1.stop();
    resolveConnect();
    await start1;

    expect(pair1.publisher.quit).toHaveBeenCalledTimes(1);
    expect(pair1.subscriber.quit).toHaveBeenCalledTimes(1);
    expect(pair1.subscriber.subscribe).not.toHaveBeenCalled();

    let resolveSubscribe!: () => void;
    let notifySubscribeStarted!: () => void;
    const subscribeStarted = new Promise<void>((resolve) => {
      notifySubscribeStarted = resolve;
    });
    const pair2 = createMockRedisPair({
      subscribe: () => {
        notifySubscribeStarted();
        return new Promise<void>((resolve) => {
          resolveSubscribe = resolve;
        });
      },
    });
    const bus2 = new SeatEventBus(undefined, 'redis://localhost:6379', {
      createRedisClient: () => pair2.publisher as never,
    });
    const start2 = bus2.startListening();
    await subscribeStarted;
    await bus2.stop();
    resolveSubscribe();
    await start2;

    expect(pair2.publisher.quit).toHaveBeenCalledTimes(1);
    expect(pair2.subscriber.quit).toHaveBeenCalledTimes(1);
  });

  it('logs subscriber end, schedules reconnect, and falls back to PG LISTEN/NOTIFY when Redis stays down', async () => {
    const first = createMockRedisPair();
    const second = createMockRedisPair({
      connectPublisher: () => Promise.reject(new Error('redis down')),
    });
    const createRedisClient = vi
      .fn()
      .mockReturnValueOnce(first.publisher as never)
      .mockReturnValueOnce(second.publisher as never);

    const pgListeners = new Map<string, Array<(...args: unknown[]) => void>>();
    const pgClient = {
      on: vi.fn((event: string, cb: (...args: unknown[]) => void) => {
        const list = pgListeners.get(event) ?? [];
        list.push(cb);
        pgListeners.set(event, list);
      }),
      removeListener: vi.fn(),
      query: vi.fn().mockResolvedValue(undefined),
    };
    const db = {
      client: {
        acquireConnection: vi.fn().mockResolvedValue(pgClient),
        releaseConnection: vi.fn().mockResolvedValue(undefined),
      },
      raw: vi.fn().mockResolvedValue(undefined),
    } as unknown as Knex;
    const onError = vi.fn();
    const bus = new SeatEventBus(db, 'redis://localhost:6379', {
      reconnectBaseDelayMs: 20,
      onError,
      createRedisClient,
    });

    await bus.startListening();
    first.subscriber.emit('end');

    expect(onError).toHaveBeenCalledWith(
      expect.any(Error),
      'redis_subscriber_end',
    );
    expect(first.publisher.quit).toHaveBeenCalledTimes(1);
    expect(first.subscriber.quit).toHaveBeenCalledTimes(1);

    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(createRedisClient).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledWith(
      expect.any(Error),
      'redis_connect_failed',
    );
    expect(db.client.acquireConnection).toHaveBeenCalledTimes(1);
    expect(pgClient.query).toHaveBeenCalledWith('LISTEN seat_events');

    await bus.stop();
  });

  it('deduplicates overlapping startListening() calls', async () => {
    let resolveConnect!: () => void;
    const { publisher } = createMockRedisPair({
      connectPublisher: () =>
        new Promise<void>((resolve) => {
          resolveConnect = resolve;
        }),
    });
    const createRedisClient = vi.fn(() => publisher as never);
    const bus = new SeatEventBus(undefined, 'redis://localhost:6379', {
      createRedisClient,
    });

    const p1 = bus.startListening();
    const p2 = bus.startListening();
    resolveConnect();
    await Promise.all([p1, p2]);

    expect(createRedisClient).toHaveBeenCalledTimes(1);
    await bus.stop();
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
