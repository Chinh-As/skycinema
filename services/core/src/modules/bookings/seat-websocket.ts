import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { SeatEventBus } from './seat-stream';

const HEARTBEAT_INTERVAL_MS = 25_000;

const MAX_PAYLOAD_BYTES = 4096;

function normalizeOrigin(origin: string): string {
  try {
    return new URL(origin).origin;
  } catch {
    return origin;
  }
}

export interface SeatWebSocketLogger {
  info: (payload: Record<string, unknown>, message: string) => void;
  warn: (payload: Record<string, unknown>, message: string) => void;
}

export interface SeatWebSocketOptions {
  maxTotalConnections?: number;
  maxConnectionsPerIp?: number;
  maxBufferedBytes?: number;
  trustProxyHops?: number;
  verifyShowtimeExists?: (showtimeId: string) => Promise<boolean>;
}

function extractClientIp(
  request: import('node:http').IncomingMessage,
  trustProxyHops: number,
): string {
  if (trustProxyHops > 0) {
    const header = request.headers['x-forwarded-for'];
    const raw = Array.isArray(header) ? header.join(',') : header;
    if (raw) {
      const parts = raw
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        return parts[Math.max(0, parts.length - trustProxyHops)] ?? 'unknown';
      }
    }
  }
  return request.socket.remoteAddress || 'unknown';
}

function rejectUpgrade(
  socket: import('node:stream').Duplex,
  statusLine: string,
): void {
  if (!socket.destroyed) {
    socket.write(`HTTP/1.1 ${statusLine}\r\nConnection: close\r\n\r\n`);
    socket.destroy();
  }
}

/** Implements the broadcast-only channel defined by contracts/seat-stream.asyncapi.yaml. */
export function createSeatWebSocketAdapter(
  server: Server,
  bus: SeatEventBus,
  allowedOrigins: string,
  logger?: SeatWebSocketLogger,
  options: SeatWebSocketOptions = {},
) {
  const maxTotalConnections = options.maxTotalConnections ?? 500;
  const maxConnectionsPerIp = options.maxConnectionsPerIp ?? 20;
  const maxBufferedBytes = options.maxBufferedBytes ?? 64 * 1024;
  const trustProxyHops = options.trustProxyHops ?? 0;
  const allowed = new Set(
    allowedOrigins
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
      .map(normalizeOrigin),
  );
  const websocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
  });
  const clients = new Set<WebSocket>();
  const connectionsByIp = new Map<string, number>();
  const pendingByIp = new Map<string, number>();
  let pendingUpgrades = 0;
  let closed = false;

  const upgrade = async (
    request: import('node:http').IncomingMessage,
    socket: import('node:stream').Duplex,
    head: Buffer,
  ) => {
    const origin = request.headers.origin
      ? normalizeOrigin(request.headers.origin)
      : '';
    let showtimeId: string;
    let rejectReason: string | null = null;
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const match = url.pathname.match(
        /^\/api\/v1\/showtimes\/([^/]+)\/seats\/stream$/,
      );
      showtimeId = decodeURIComponent(match?.[1] ?? '').trim();
      if (!showtimeId || /[\s/\\?#]/.test(showtimeId)) {
        rejectReason = 'INVALID_SHOWTIME_PATH';
      } else if (!origin || !allowed.has(origin)) {
        rejectReason = 'ORIGIN_NOT_ALLOWED';
      }
    } catch {
      showtimeId = '';
      rejectReason = 'MALFORMED_UPGRADE_URL';
    }
    if (rejectReason) {
      logger?.warn(
        {
          requestId: request.headers['x-request-id'],
          reason: rejectReason,
        },
        'Rejected seat WebSocket upgrade',
      );
      rejectUpgrade(
        socket,
        rejectReason === 'ORIGIN_NOT_ALLOWED'
          ? '403 Forbidden'
          : '400 Bad Request',
      );
      return;
    }

    const clientIp = extractClientIp(request, trustProxyHops);
    const totalConnections = clients.size + pendingUpgrades;
    if (totalConnections >= maxTotalConnections) {
      logger?.warn(
        {
          requestId: request.headers['x-request-id'],
          clientIp,
          reason: 'MAX_TOTAL_CONNECTIONS',
        },
        'Rejected seat WebSocket upgrade',
      );
      rejectUpgrade(socket, '429 Too Many Requests');
      return;
    }
    const ipConnections =
      (connectionsByIp.get(clientIp) ?? 0) + (pendingByIp.get(clientIp) ?? 0);
    if (ipConnections >= maxConnectionsPerIp) {
      logger?.warn(
        {
          requestId: request.headers['x-request-id'],
          clientIp,
          reason: 'MAX_CONNECTIONS_PER_IP',
        },
        'Rejected seat WebSocket upgrade',
      );
      rejectUpgrade(socket, '429 Too Many Requests');
      return;
    }

    const acceptUpgrade = () => {
      websocketServer.handleUpgrade(request, socket, head, (client) => {
        logger?.info(
          {
            requestId: request.headers['x-request-id'],
            showtimeId,
          },
          'Accepted seat WebSocket upgrade',
        );
        websocketServer.emit(
          'connection',
          client,
          request,
          showtimeId,
          clientIp,
        );
      });
    };

    if (options.verifyShowtimeExists) {
      pendingUpgrades += 1;
      pendingByIp.set(clientIp, (pendingByIp.get(clientIp) ?? 0) + 1);
      let pendingReleased = false;
      const releasePending = () => {
        if (pendingReleased) return;
        pendingReleased = true;
        pendingUpgrades -= 1;
        const remainingPending = (pendingByIp.get(clientIp) ?? 0) - 1;
        if (remainingPending <= 0) pendingByIp.delete(clientIp);
        else pendingByIp.set(clientIp, remainingPending);
      };
      try {
        let exists = false;
        try {
          exists = await options.verifyShowtimeExists(showtimeId);
        } catch (err) {
          logger?.warn(
            {
              requestId: request.headers['x-request-id'],
              showtimeId,
              err,
              reason: 'SHOWTIME_VERIFY_ERROR',
            },
            'Rejected seat WebSocket upgrade',
          );
          exists = false;
        }
        if (socket.destroyed) {
          logger?.warn(
            {
              requestId: request.headers['x-request-id'],
              showtimeId,
              reason: 'UPGRADE_ABORTED',
            },
            'Rejected seat WebSocket upgrade',
          );
          return;
        }
        if (closed) {
          logger?.warn(
            {
              requestId: request.headers['x-request-id'],
              showtimeId,
              reason: 'SERVER_CLOSING',
            },
            'Rejected seat WebSocket upgrade',
          );
          rejectUpgrade(socket, '503 Service Unavailable');
          return;
        }
        if (!exists) {
          logger?.warn(
            {
              requestId: request.headers['x-request-id'],
              showtimeId,
              reason: 'SHOWTIME_NOT_FOUND',
            },
            'Rejected seat WebSocket upgrade',
          );
          rejectUpgrade(socket, '404 Not Found');
          return;
        }
        acceptUpgrade();
      } finally {
        releasePending();
      }
      return;
    }

    acceptUpgrade();
  };

  websocketServer.on(
    'connection',
    (
      client: WebSocket,
      _request: import('node:http').IncomingMessage,
      showtimeId: string,
      clientIp: string,
    ) => {
      clients.add(client);
      connectionsByIp.set(clientIp, (connectionsByIp.get(clientIp) ?? 0) + 1);
      let isAlive = true;
      let cleanedUp = false;
      let unsubscribe: () => void = () => undefined;
      let heartbeat: ReturnType<typeof setInterval> | null = null;
      const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        if (heartbeat !== null) clearInterval(heartbeat);
        unsubscribe();
        clients.delete(client);
        const remaining = (connectionsByIp.get(clientIp) ?? 0) - 1;
        if (remaining <= 0) connectionsByIp.delete(clientIp);
        else connectionsByIp.set(clientIp, remaining);
      };
      const send = (payload: unknown) => {
        if (client.bufferedAmount > maxBufferedBytes) {
          logger?.warn(
            {
              showtimeId,
              bufferedAmount: client.bufferedAmount,
              reason: 'BACKPRESSURE_LIMIT',
            },
            'Closed slow seat WebSocket client',
          );
          cleanup();
          if (client.readyState === WebSocket.OPEN) {
            client.close(1008, 'Backpressure limit exceeded');
          } else if (client.readyState !== WebSocket.CLOSED) {
            client.terminate();
          }
          return;
        }
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify(payload), (err) => {
            if (err) cleanup();
          });
        }
      };
      client.on('pong', () => {
        isAlive = true;
      });
      send({
        type: 'heartbeat',
        showtimeId,
        serverNowIso: new Date().toISOString(),
      });
      unsubscribe = bus.subscribe(showtimeId, (event) => {
        if (
          event.showtimeId !== showtimeId ||
          !Number.isFinite(Date.parse(event.serverNowIso)) ||
          !Array.isArray(event.changedSeats) ||
          !event.changedSeats.every(
            (seat) =>
              seat &&
              typeof seat.seatId === 'string' &&
              seat.seatId.trim().length > 0 &&
              ['available', 'held_by_other', 'sold', 'unavailable'].includes(
                seat.status,
              ),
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
      heartbeat = setInterval(() => {
        if (!isAlive) {
          cleanup();
          client.terminate();
          return;
        }
        isAlive = false;
        if (client.readyState === WebSocket.OPEN) {
          client.ping(() => undefined);
        }
        send({
          type: 'heartbeat',
          showtimeId,
          serverNowIso: new Date().toISOString(),
        });
      }, HEARTBEAT_INTERVAL_MS);
      heartbeat.unref?.();
      client.on('close', cleanup);
      client.on('error', cleanup);
      client.on('message', () => undefined);
    },
  );

  server.on('upgrade', upgrade);
  return {
    close() {
      closed = true;
      server.off('upgrade', upgrade);
      for (const client of clients) client.close(1001, 'Server shutting down');
      websocketServer.close();
    },
  };
}
