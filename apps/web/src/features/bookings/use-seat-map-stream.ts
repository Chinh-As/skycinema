import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

/**
 * Subscribes to Server-Sent Events for live seat-status deltas on a showtime
 * and reports whether callers should fall back to polling (`!isConnected`).
 */
export function useSeatMapStream(
  showtimeId: string | undefined,
  enabled: boolean,
) {
  const queryClient = useQueryClient();
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!enabled || !showtimeId || typeof EventSource === 'undefined') {
      return;
    }

    const base = (import.meta.env.VITE_API_URL || '/api/v1').replace(
      /\/+$/,
      '',
    );
    const source = new EventSource(
      `${base}/showtimes/${encodeURIComponent(showtimeId)}/seats/stream`,
      { withCredentials: true },
    );

    const handleDelta = () => {
      void queryClient.invalidateQueries({
        queryKey: ['showtime-seat-map', showtimeId],
      });
    };

    source.addEventListener('open', () => setIsConnected(true));
    source.addEventListener('heartbeat', () => setIsConnected(true));
    source.addEventListener('seat_delta', handleDelta);
    source.addEventListener('error', () => {
      setIsConnected(false);
    });

    return () => {
      source.removeEventListener('seat_delta', handleDelta);
      source.close();
      setIsConnected(false);
    };
  }, [showtimeId, enabled, queryClient]);

  return { isConnected };
}
