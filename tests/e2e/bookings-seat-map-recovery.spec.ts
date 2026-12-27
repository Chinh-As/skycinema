import { expect, test } from '@playwright/test';
import type { ShowtimeSeatsResponse } from '@skycinema/contracts';

const NOW = new Date('2026-12-14T10:00:00.000Z');
const SEATS_URL = '**/api/v1/showtimes/demo-showtime-01/seats';
const ROUTE = '/showtimes/demo-showtime-01/seats';

function seatMap(withHold = false): ShowtimeSeatsResponse {
  return {
    data: {
      showtimeId: 'demo-showtime-01',
      movieId: 'movie-01',
      movieTitle: 'Phim kiểm thử',
      ageRating: 'P',
      formatLabel: '2D',
      durationMinutes: 120,
      cinemaId: 'cinema-01',
      cinemaName: 'SkyCinema',
      roomName: 'Phòng 01',
      startsAtIso: '2026-12-15T10:00:00.000Z',
      rows: ['A'],
      seats: ['A1', 'A2'].map((code, index) => ({
        id: `seat-${code}`,
        code,
        row: 'A',
        col: index + 1,
        type: 'standard',
        priceVnd: 75_000,
        seatCount: 1,
        status: withHold && index === 0 ? 'held_by_me' : 'available',
      })),
      onlineBookingClosed: false,
      serverNowIso: NOW.toISOString(),
      layoutSource: 'cinemas_api',
      activeHold: withHold
        ? {
            holdId: '00000000-0000-4000-8000-000000000001',
            showtimeId: 'demo-showtime-01',
            seatIds: ['seat-A1'],
            expiresAtIso: '2026-12-14T10:05:00.000Z',
            subtotalVnd: 75_000,
          }
        : null,
    },
  };
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Seat updates use WebSocket; remove it so the page falls back to polling.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'WebSocket');
  });
});

test('keeps selected seats on background failure and restores controls only after recovery', async ({
  page,
}) => {
  let unavailable = false;
  await page.route(SEATS_URL, (route) =>
    unavailable ? route.abort('failed') : route.fulfill({ json: seatMap() }),
  );
  await page.goto(ROUTE);
  await page
    .getByRole('button', { name: 'Tăng số lượng vé Ghế thường' })
    .click();
  const seat = page.getByRole('button', { name: /^Ghế A1,/ });
  await seat.click();
  await expect(seat).toHaveAttribute('aria-pressed', 'true');

  unavailable = true;
  await page.clock.fastForward(12_000);
  const warning = page.getByRole('status').filter({
    hasText: 'Không thể cập nhật sơ đồ ghế',
  });
  await expect(warning).toBeVisible();
  await expect(seat).toBeVisible();
  await expect(seat).toBeDisabled();
  await expect(seat).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'Giữ ghế & Tiếp tục', exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Bỏ chọn ghế A1', exact: true }),
  ).toBeDisabled();

  await page.setViewportSize({ width: 360, height: 800 });
  await expect(
    page.getByRole('button', { name: 'Tiếp tục', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Thử tải lại', exact: true }).click();
  await expect(warning).toBeVisible();
  await expect(seat).toBeDisabled();

  unavailable = false;
  await page.getByRole('button', { name: 'Thử tải lại', exact: true }).click();
  await expect(warning).toHaveCount(0);
  await expect(seat).toBeEnabled();
  await expect(seat).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('button', { name: 'Tiếp tục', exact: true }),
  ).toBeEnabled();
});

test('keeps initial load errors and retry behavior', async ({ page }) => {
  await page.route(SEATS_URL, (route) => route.abort('failed'));
  await page.goto(ROUTE);
  await expect(
    page.getByRole('heading', { name: 'Không thể tải sơ đồ ghế' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Ghế A1,/ })).toHaveCount(0);
  await page.route(SEATS_URL, (route) => route.fulfill({ json: seatMap() }));
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await page
    .getByRole('button', { name: 'Tăng số lượng vé Ghế thường' })
    .click();
  await expect(page.getByRole('button', { name: /^Ghế A1,/ })).toBeEnabled();
});

test('replaces cached seats when the showtime no longer exists', async ({
  page,
}) => {
  await page.route(SEATS_URL, (route) => route.fulfill({ json: seatMap() }));
  await page.goto(ROUTE);
  await expect(page.getByRole('button', { name: /^Ghế A1,/ })).toBeVisible();
  await page.route(SEATS_URL, (route) =>
    route.fulfill({
      status: 404,
      json: {
        error: { code: 'SHOWTIME_NOT_FOUND', message: 'Suất chiếu đã bị gỡ.' },
        requestId: 'test-not-found',
      },
    }),
  );
  await page.clock.fastForward(12_000);
  await expect(
    page.getByRole('heading', { name: 'Không tìm thấy suất chiếu' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Ghế A1,/ })).toHaveCount(0);
});

test('blocks continuing an existing hold while availability is stale', async ({
  page,
}) => {
  await page.route(SEATS_URL, (route) =>
    route.fulfill({ json: seatMap(true) }),
  );
  await page.goto(ROUTE);
  const continueButton = page.getByRole('button', {
    name: 'Đã giữ ghế · Tiếp tục',
    exact: true,
  });
  await expect(continueButton).toBeEnabled();
  await page.route(SEATS_URL, (route) => route.abort('failed'));
  await page.clock.fastForward(12_000);
  await expect(continueButton).toBeDisabled();
  await expect(
    page.getByRole('button', { name: 'Giải phóng ghế đang giữ', exact: true }),
  ).toBeEnabled();
});
