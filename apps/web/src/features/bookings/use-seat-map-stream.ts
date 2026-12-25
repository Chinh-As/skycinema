import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

/** Subscribes to public WebSocket seat deltas and falls back to polling while disconnected. */
export function useSeatMapStream(
  showtimeId: string | undefined,
  enabled: boolean,
) {
  const queryClient = useQueryClient();
  const [isConnected, setIsConnected] = useState(false);
  const reconnectTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || !showtimeId || typeof WebSocket === 'undefined') return;

    const base = (import.meta.env.VITE_API_URL || '/api/v1').replace(
      /\/+$/,
      '',
    );
    const websocketBase = new URL(base, window.location.origin);
    websocketBase.protocol =
      websocketBase.protocol === 'https:' ? 'wss:' : 'ws:';
    let stopped = false;
    let attempt = 0;
    let hasConnectedOnce = false;
    let socket: WebSocket | null = null;

    const invalidateSeatMap = () => {
      void queryClient.invalidateQueries({
        queryKey: ['showtime-seat-map', showtimeId],
      });
    };

    const connect = () => {
      if (stopped) return;
      socket = new WebSocket(
        `${websocketBase}/showtimes/${encodeURIComponent(showtimeId)}/seats/stream`,
      );
      socket.addEventListener('open', () => {
        if (stopped) return;
        const isReconnect = hasConnectedOnce || attempt > 0;
        hasConnectedOnce = true;
        attempt = 0;
        setIsConnected(true);
        if (isReconnect) {
          invalidateSeatMap();
        }
      });
      socket.addEventListener('message', (event) => {
        if (stopped) return;
        try {
          const payload = JSON.parse(String(event.data)) as { type?: string };
          if (payload.type === 'seat_delta') invalidateSeatMap();
        } catch {
          // Public transport frames are untrusted; ignore malformed data.
        }
      });
      socket.addEventListener('error', () => {
        if (!stopped) setIsConnected(false);
      });
      socket.addEventListener('close', () => {
        if (stopped) return;
        setIsConnected(false);
        const delay = Math.min(
          30_000,
          500 * 2 ** Math.min(attempt, 6) + Math.random() * 250,
        );
        attempt += 1;
        reconnectTimer.current = window.setTimeout(connect, delay);
      });
    };

    connect();
    return () => {
      stopped = true;
      if (reconnectTimer.current !== null) {
        window.clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
      socket?.close();
      setIsConnected(false);
    };
  }, [enabled, queryClient, showtimeId]);

  return { isConnected };
}
