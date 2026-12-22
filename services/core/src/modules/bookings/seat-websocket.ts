import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { SeatEventBus } from './seat-stream';

const HEARTBEAT_INTERVAL_MS = 25_000;

export interface SeatWebSocketLogger {
  info: (payload: Record<string, unknown>, message: string) => void;
  warn: (payload: Record<string, unknown>, message: string) => void;
}

/** Implements the broadcast-only channel defined by contracts/seat-stream.asyncapi.yaml. */
export function createSeatWebSocketAdapter(
  server: Server,
  bus: SeatEventBus,
  allowedOrigins: string,
  logger?: SeatWebSocketLogger,
) {
  const allowed = new Set(
    allowedOrigins
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
      .map((origin) => {
        try {
          return new URL(origin).origin;
        } catch {
          return origin;
        }
      }),
  );
  const websocketServer = new WebSocketServer({ noServer: true });
  const clients = new Set<WebSocket>();

  const upgrade = (
    request: import('node:http').IncomingMessage,
    socket: import('node:stream').Duplex,
    head: Buffer,
  ) => {
    const origin = request.headers.origin;
    let showtimeId: string;
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const match = url.pathname.match(
        /^\/api\/v1\/showtimes\/([^/]+)\/seats\/stream$/,
      );
      showtimeId = decodeURIComponent(match?.[1] ?? '').trim();
      if (
        !showtimeId ||
        /[\s/\\?#]/.test(showtimeId) ||
        !origin ||
        !allowed.has(origin)
      ) {
        logger?.warn(
          {
            requestId: request.headers['x-request-id'],
            reason:
              !showtimeId || /[\s/\\?#]/.test(showtimeId)
                ? 'INVALID_SHOWTIME_PATH'
                : 'ORIGIN_NOT_ALLOWED',
          },
          'Rejected seat WebSocket upgrade',
        );
        socket.destroy();
        return;
      }
    } catch {
      logger?.warn(
        {
          requestId: request.headers['x-request-id'],
          reason: 'MALFORMED_UPGRADE_URL',
        },
        'Rejected seat WebSocket upgrade',
      );
      socket.destroy();
      return;
    }
    websocketServer.handleUpgrade(request, socket, head, (client) => {
      logger?.info(
        {
          requestId: request.headers['x-request-id'],
          showtimeId,
        },
        'Accepted seat WebSocket upgrade',
      );
      websocketServer.emit('connection', client, request, showtimeId);
    });
  };

  websocketServer.on(
    'connection',
    (
      client: WebSocket,
      _request: import('node:http').IncomingMessage,
      showtimeId: string,
    ) => {
      clients.add(client);
      const send = (payload: unknown) => {
        if (client.readyState === WebSocket.OPEN)
          client.send(JSON.stringify(payload));
      };
      send({
        type: 'heartbeat',
        showtimeId,
        serverNowIso: new Date().toISOString(),
      });
      const unsubscribe = bus.subscribe(showtimeId, (event) => {
        if (
          event.showtimeId !== showtimeId ||
          !Number.isFinite(Date.parse(event.serverNowIso)) ||
          !Array.isArray(event.changedSeats) ||
          !event.changedSeats.every(
            (seat) =>
              seat &&
              typeof seat.seatId === 'string' &&
              seat.seatId.trim().length > 0 &&
              ['available', 'held_by_other', 'sold'].includes(seat.status),
          )
        )
          return;
        send({
          type: 'seat_delta',
          showtimeId,
          serverNowIso: event.serverNowIso,
          changedSeats: event.changedSeats.map(({ seatId, status }) => ({
            seatId,
            status,
          })),
        });
      });
      const heartbeat = setInterval(() => {
        send({
          type: 'heartbeat',
          showtimeId,
          serverNowIso: new Date().toISOString(),
        });
      }, HEARTBEAT_INTERVAL_MS);
      heartbeat.unref?.();
      const cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        clients.delete(client);
      };
      client.on('close', cleanup);
      client.on('error', cleanup);
      client.on('message', () => undefined);
    },
  );

  server.on('upgrade', upgrade);
  return {
    close() {
      server.off('upgrade', upgrade);
      for (const client of clients) client.close(1001, 'Server shutting down');
      websocketServer.close();
    },
  };
}
