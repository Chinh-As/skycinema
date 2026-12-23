import { EventEmitter } from 'node:events';
import type { Knex } from 'knex';
import { createClient, type RedisClientType } from 'redis';

export interface SeatDeltaEvent {
  showtimeId: string;
  changedSeats: Array<{
    seatId: string;
    status: 'available' | 'held_by_other' | 'sold';
  }>;
  serverNowIso: string;
}

const SEAT_EVENTS_CHANNEL = 'seat_events';

export class SeatEventBus {
  private readonly emitter = new EventEmitter();
  private readonly db?: Knex;
  private readonly redisUrl?: string;
  private listenerClient: import('pg').PoolClient | null = null;
  private redisSubscriber: RedisClientType | null = null;
  private redisPublisher: RedisClientType | null = null;
  private transportMode: 'none' | 'redis' | 'pg' = 'none';
  private started = false;

  constructor(database?: Knex, redisUrl?: string) {
    this.db = database;
    this.redisUrl = redisUrl;
    this.emitter.setMaxListeners(0);
  }

  private isRedisListening(): boolean {
    return (
      this.transportMode === 'redis' && Boolean(this.redisSubscriber?.isReady)
    );
  }

  async startListening(): Promise<void> {
    if (this.started || !this.db) return;

    if (this.redisUrl) {
      let publisher: RedisClientType | null = null;
      let subscriber: RedisClientType | null = null;
      try {
        publisher = createClient({ url: this.redisUrl });
        subscriber = publisher.duplicate();
        publisher.on('error', () => undefined);
        subscriber.on('error', () => undefined);
        await Promise.all([publisher.connect(), subscriber.connect()]);
        await subscriber.subscribe(SEAT_EVENTS_CHANNEL, (payload) => {
          this.emitPayload(payload);
        });
        this.redisPublisher = publisher;
        this.redisSubscriber = subscriber;
        this.transportMode = 'redis';
        this.started = true;
        return;
      } catch {
        await Promise.allSettled([publisher?.quit(), subscriber?.quit()]);
        this.redisPublisher = null;
        this.redisSubscriber = null;
        this.transportMode = 'none';
      }
    }

    let client: import('pg').PoolClient | null = null;
    const handleDisconnect = () => {
      if (client && this.listenerClient === client) {
        this.listenerClient = null;
        this.transportMode = 'none';
        this.started = false;
      }
    };
    try {
      client =
        (await this.db.client.acquireConnection()) as import('pg').PoolClient;
      client.on('notification', (msg) => {
        if (msg.channel === SEAT_EVENTS_CHANNEL && msg.payload)
          this.emitPayload(msg.payload);
      });
      client.on('error', handleDisconnect);
      client.on('end', handleDisconnect);
      await client.query(`LISTEN ${SEAT_EVENTS_CHANNEL}`);
      this.listenerClient = client;
      this.transportMode = 'pg';
      this.started = true;
    } catch {
      if (client) {
        client.removeListener('error', handleDisconnect);
        client.removeListener('end', handleDisconnect);
        await this.db.client.releaseConnection(client).catch(() => undefined);
      }
      this.started = false;
      this.listenerClient = null;
      this.transportMode = 'none';
    }
  }

  async stop(): Promise<void> {
    const client = this.listenerClient;
    this.listenerClient = null;
    this.transportMode = 'none';
    this.started = false;
    if (client && this.db) {
      try {
        await client.query(`UNLISTEN ${SEAT_EVENTS_CHANNEL}`);
      } catch {
        // Ignore teardown errors during shutdown.
      }
      await this.db.client.releaseConnection(client);
    }
    await Promise.allSettled([
      this.redisPublisher?.quit(),
      this.redisSubscriber?.quit(),
    ]);
    this.redisPublisher = null;
    this.redisSubscriber = null;
  }

  private emitPayload(payload: string): void {
    try {
      const event = JSON.parse(payload) as SeatDeltaEvent;
      this.emitter.emit(event.showtimeId, event);
    } catch {
      // Ignore malformed notification payloads.
    }
  }

  async publish(event: SeatDeltaEvent, trx?: Knex.Transaction): Promise<void> {
    const serialized = JSON.stringify(event);
    if (this.redisPublisher?.isReady) {
      try {
        await this.redisPublisher.publish(SEAT_EVENTS_CHANNEL, serialized);
        if (this.isRedisListening()) {
          return;
        }
        this.emitter.emit(event.showtimeId, event);
        return;
      } catch {
        // Fall through to PostgreSQL/local delivery when Redis is unavailable.
      }
    }
    const runner = trx ?? this.db;
    if (runner) {
      try {
        await runner.raw('SELECT pg_notify(?, ?)', [
          SEAT_EVENTS_CHANNEL,
          serialized,
        ]);
        if (this.transportMode === 'pg' && this.listenerClient) {
          return;
        }
      } catch {
        // Fall through to local emitter when LISTEN/NOTIFY is unavailable.
      }
    }
    this.emitter.emit(event.showtimeId, event);
  }

  subscribe(
    showtimeId: string,
    listener: (event: SeatDeltaEvent) => void,
  ): () => void {
    this.emitter.on(showtimeId, listener);
    return () => {
      this.emitter.off(showtimeId, listener);
    };
  }
}
