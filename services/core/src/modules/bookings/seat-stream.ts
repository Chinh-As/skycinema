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

export interface SeatEventBusOptions {
  onError?: (err: unknown, context: string) => void;
  reconnectBaseDelayMs?: number;
  reconnectMaxDelayMs?: number;
}

const SEAT_EVENTS_CHANNEL = 'seat_events';

export class SeatEventBus {
  private readonly emitter = new EventEmitter();
  private readonly db?: Knex;
  private readonly redisUrl?: string;
  private readonly onError?: (err: unknown, context: string) => void;
  private readonly reconnectBaseDelayMs: number;
  private readonly reconnectMaxDelayMs: number;
  private listenerClient: import('pg').PoolClient | null = null;
  private redisSubscriber: RedisClientType | null = null;
  private redisPublisher: RedisClientType | null = null;
  private transportMode: 'none' | 'redis' | 'pg' = 'none';
  private started = false;
  private stopped = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private listenerHandlers: {
    notification: (msg: import('pg').Notification) => void;
    error: (err?: unknown) => void;
    end: () => void;
  } | null = null;

  constructor(
    database?: Knex,
    redisUrl?: string,
    options: SeatEventBusOptions = {},
  ) {
    this.db = database;
    this.redisUrl = redisUrl;
    this.onError = options.onError;
    this.reconnectBaseDelayMs = options.reconnectBaseDelayMs ?? 1000;
    this.reconnectMaxDelayMs = options.reconnectMaxDelayMs ?? 30_000;
    this.emitter.setMaxListeners(0);
  }

  private isRedisListening(): boolean {
    return (
      this.transportMode === 'redis' && Boolean(this.redisSubscriber?.isReady)
    );
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer || !this.db) return;
    const delay = Math.min(
      this.reconnectMaxDelayMs,
      this.reconnectBaseDelayMs * 2 ** this.reconnectAttempt,
    );
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.startListening();
    }, delay);
    this.reconnectTimer.unref?.();
  }

  async startListening(): Promise<void> {
    if (this.started || !this.db) return;
    this.stopped = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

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
    let detachListeners: (() => void) | null = null;
    try {
      client =
        (await this.db.client.acquireConnection()) as import('pg').PoolClient;
      if (this.stopped) {
        await this.db.client.releaseConnection(client).catch(() => undefined);
        client = null;
        return;
      }
      const listenerClient = client;
      const onNotification = (msg: import('pg').Notification) => {
        if (msg.channel === SEAT_EVENTS_CHANNEL && msg.payload)
          this.emitPayload(msg.payload);
      };
      const handleError = (err?: unknown) => {
        handleDisconnect(err);
      };
      const handleEnd = () => {
        handleDisconnect();
      };
      const handleDisconnect = (err?: unknown) => {
        if (this.listenerClient !== listenerClient) return;
        this.listenerClient = null;
        this.transportMode = 'none';
        this.started = false;
        detachListeners?.();
        this.listenerHandlers = null;
        if (err) {
          this.onError?.(err, 'pg_listener_error');
        }
        void this.db?.client
          .releaseConnection(listenerClient)
          .catch(() => undefined);
        this.scheduleReconnect();
      };
      detachListeners = () => {
        listenerClient.removeListener('notification', onNotification);
        listenerClient.removeListener('error', handleError);
        listenerClient.removeListener('end', handleEnd);
      };
      listenerClient.on('notification', onNotification);
      listenerClient.on('error', handleError);
      listenerClient.on('end', handleEnd);
      await listenerClient.query(`LISTEN ${SEAT_EVENTS_CHANNEL}`);
      if (this.stopped) {
        detachListeners();
        this.listenerHandlers = null;
        await this.db.client
          .releaseConnection(listenerClient)
          .catch(() => undefined);
        client = null;
        return;
      }
      this.listenerClient = listenerClient;
      this.transportMode = 'pg';
      this.started = true;
      this.reconnectAttempt = 0;
      this.listenerHandlers = {
        notification: onNotification,
        error: handleError,
        end: handleEnd,
      };
    } catch (err) {
      if (client) {
        detachListeners?.();
        await this.db.client.releaseConnection(client).catch(() => undefined);
      }
      this.listenerHandlers = null;
      this.started = false;
      this.listenerClient = null;
      this.transportMode = 'none';
      this.onError?.(err, 'pg_listener_connect_failed');
      this.scheduleReconnect();
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const client = this.listenerClient;
    const handlers = this.listenerHandlers;
    this.listenerClient = null;
    this.listenerHandlers = null;
    this.transportMode = 'none';
    this.started = false;
    if (client && this.db) {
      if (handlers) {
        client.removeListener('notification', handlers.notification);
        client.removeListener('error', handlers.error);
        client.removeListener('end', handlers.end);
      }
      try {
        await client.query(`UNLISTEN ${SEAT_EVENTS_CHANNEL}`);
      } catch {
        // Ignore teardown errors during shutdown.
      }
      await this.db.client.releaseConnection(client).catch(() => undefined);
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
