import { describe, expect, it } from 'vitest';
import { seatStreamUrl } from '@/features/bookings/use-seat-map-stream';
import vercel from '../../apps/web/vercel.json';

describe('seat map stream URL', () => {
  const site = 'https://web.example.org';
  const core = 'https://core.example.org';
  const path = '/api/v1/showtimes/705/seats/stream';
  it('keeps the Vite and Docker proxies on the local origin', () => {
    expect(seatStreamUrl('705', 'http://localhost:8080')).toBe(
      'ws://localhost:8080' + path,
    );
    expect(seatStreamUrl('705', site, '/api/v1/', '')).toBe(
      'wss://web.example.org' + path,
    );
  });
  it('connects directly to the Vercel rewrite target for a relative API', () => {
    const rewrite = vercel.rewrites.find((r) => r.source === '/api/:path*');
    const target = new URL(rewrite!.destination);
    expect(seatStreamUrl('705', site, '/api/v1', target.origin)).toBe(
      'wss://' + target.host + path,
    );
  });
  it('honors an absolute API override and encodes the showtime as one segment', () => {
    expect(
      seatStreamUrl('a/b', site, 'https://other.example.org/v2/', core),
    ).toBe('wss://other.example.org/v2/showtimes/a%2Fb/seats/stream');
  });
  it.each([
    'http://example.org',
    'ftp://example.org',
    'https://test@example.org',
    '/api/v1?x=1',
    '/api#v1',
    'https://[',
  ])('keeps polling for %s on an HTTPS page', (base) => {
    expect(seatStreamUrl('705', site, base)).toBeNull();
  });
});
