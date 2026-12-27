import { afterEach, describe, expect, it, vi } from 'vitest';
import { assistantApi } from '../../apps/web/src/features/assistant/assistant-api';
import { parseQuestion } from '../../apps/web/src/features/assistant/assistant-intent';

describe('Live public-only assistant (T054)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('classifies mutation and personal-data requests as blocked intents', () => {
    const ctx = {
      today: '2026-12-20',
      movies: [{ id: 'm1', title: 'Đào, Phở và Piano' }],
      cinemas: [{ id: 'c1', name: 'SkyCinema Nguyễn Trãi' }],
    };
    expect(parseQuestion('Đặt vé giúp tôi tối nay', ctx).kind).toBe('action');
    expect(parseQuestion('Hủy đơn hàng của tôi', ctx).kind).toBe('personal');
    expect(parseQuestion('Xem lịch sử đặt vé của tôi', ctx).kind).toBe(
      'personal',
    );
    expect(parseQuestion('Lịch chiếu tối nay', ctx).kind).toBe('schedule');
  });

  it('queries only public /movies and /showtimes endpoints and never sends Authorization header', async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/movies/showtime-options')) {
        return Response.json({ data: { dates: [], cinemas: [], movies: [] } });
      }
      if (url.includes('/movies')) {
        return new Response(
          JSON.stringify({
            data: [],
            pagination: { page: 1, pageSize: 100, total: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/showtimes')) {
        return new Response(
          JSON.stringify({
            data: [],
            pagination: { page: 1, pageSize: 100, total: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected private call: ${url}`);
    });
    vi.stubGlobal('fetch', fetchSpy);

    const answer = await assistantApi.ask('Đặt vé giúp tôi');
    expect(answer.lead.map((s) => s.text).join('')).toContain(
      'không đặt, giữ chỗ',
    );

    for (const [url, init] of fetchSpy.mock.calls) {
      expect(String(url)).toMatch(/\/api\/v1\/(movies|showtimes)/);
      const headers = new Headers((init as RequestInit | undefined)?.headers);
      expect(headers.get('Authorization')).toBeNull();
    }
  });
});
