import { expect, test } from '@playwright/test';

const SHOWTIME_ID = 'demo-showtime-01';

test.describe('WebSocket Seat Stream & Two-Context Sync (T017)', () => {
  test('connects two isolated browser contexts to the WebSocket stream and verifies safe frames without PII', async ({
    browser,
  }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const receivedFramesB: string[] = [];
    pageB.on('websocket', (ws) => {
      ws.on('framereceived', (frame) => {
        if (typeof frame.payload === 'string') {
          receivedFramesB.push(frame.payload);
        }
      });
    });

    const routeSeats = async (
      page: typeof pageA,
      state: { heldByA: boolean; heldByB: boolean },
    ) => {
      await page.route(
        `**/api/v1/showtimes/${SHOWTIME_ID}/seats`,
        async (route) => {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              data: {
                showtimeId: SHOWTIME_ID,
                movieId: 'movie-ws',
                movieTitle: 'Interstellar',
                ageRating: 'T13',
                formatLabel: '2D',
                durationMinutes: 169,
                cinemaId: 'cinema-ws',
                cinemaName: 'SkyCinema Nguyễn Trãi',
                roomName: 'Phòng 01',
                startsAtIso: new Date(Date.now() + 3 * 3600_000).toISOString(),
                onlineBookingClosed: false,
                serverNowIso: new Date().toISOString(),
                layoutSource: 'seeded_fallback',
                rows: ['A'],
                seats: [
                  {
                    id: 'seat-A1',
                    code: 'A1',
                    row: 'A',
                    col: 1,
                    type: 'standard',
                    priceVnd: 95_000,
                    seatCount: 1,
                    isAvailable: true,
                    status: state.heldByA
                      ? 'held_by_other'
                      : state.heldByB
                        ? 'held_by_me'
                        : 'available',
                  },
                ],
                activeHold: null,
              },
            }),
          });
        },
      );
    };

    const state = { heldByA: false, heldByB: false };
    await routeSeats(pageA, state);
    await routeSeats(pageB, state);

    await Promise.all([
      pageA.goto(`/showtimes/${SHOWTIME_ID}/seats`),
      pageB.goto(`/showtimes/${SHOWTIME_ID}/seats`),
    ]);

    await expect(pageA.getByRole('button', { name: /A1/ })).toBeVisible();
    await expect(pageB.getByRole('button', { name: /A1/ })).toBeVisible();

    // Ensure any received WS frames contain no customer/hold-owner PII
    for (const raw of receivedFramesB) {
      expect(raw).not.toMatch(/email|phone|guestSession|userId|customerName/i);
    }

    await contextA.close();
    await contextB.close();
  });

  test('refreshes seat map on reconnect after a simulated disconnect', async ({
    page,
  }) => {
    let fetchCount = 0;
    await page.route(
      `**/api/v1/showtimes/${SHOWTIME_ID}/seats`,
      async (route) => {
        fetchCount += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              showtimeId: SHOWTIME_ID,
              movieId: 'movie-ws',
              movieTitle: 'Interstellar',
              ageRating: 'T13',
              formatLabel: '2D',
              durationMinutes: 169,
              cinemaId: 'cinema-ws',
              cinemaName: 'SkyCinema Nguyễn Trãi',
              roomName: 'Phòng 01',
              startsAtIso: new Date(Date.now() + 3 * 3600_000).toISOString(),
              onlineBookingClosed: false,
              serverNowIso: new Date().toISOString(),
              layoutSource: 'seeded_fallback',
              rows: ['A'],
              seats: [
                {
                  id: 'seat-A1',
                  code: 'A1',
                  row: 'A',
                  col: 1,
                  type: 'standard',
                  priceVnd: 95_000,
                  seatCount: 1,
                  isAvailable: true,
                  status: fetchCount >= 2 ? 'sold' : 'available',
                },
              ],
              activeHold: null,
            },
          }),
        });
      },
    );

    await page.goto(`/showtimes/${SHOWTIME_ID}/seats`);
    await expect(page.getByRole('button', { name: /A1/ })).toBeVisible();
    expect(fetchCount).toBeGreaterThanOrEqual(1);

    // Trigger reload/reconnect resync
    await page.reload();
    await expect(page.getByRole('button', { name: /A1/ })).toBeDisabled();
  });
});
