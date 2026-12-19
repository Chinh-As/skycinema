import { expect, test } from '@playwright/test';
import { createSeatHoldResponseSchema } from '@skycinema/contracts';

const SWITCH_SHOWTIMES_PAYLOAD = {
  data: [
    {
      id: 'demo-showtime-01',
      movieTitle: 'Đào, Phở và Piano',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 03',
      startsAt: '2026-12-20T19:30:00+07:00',
      format: '2D Phụ đề',
    },
    {
      id: 'demo-showtime-02',
      movieTitle: 'Mai',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 02',
      startsAt: '2026-12-20T21:45:00+07:00',
      format: '2D Tiếng Việt',
    },
  ],
};

test('chỉ giải phóng ghế sau khi xác nhận đổi sang suất khác', async ({
  page,
}) => {
  await page.route('**/api/v1/showtimes?*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SWITCH_SHOWTIMES_PAYLOAD),
    });
  });

  const response = await page.request.post(
    '/api/v1/showtimes/demo-showtime-01/holds',
    { data: { seatIds: ['seat-A7'] } },
  );
  expect(response.status()).toBe(201);
  const { holdId } = createSeatHoldResponseSchema.parse(
    await response.json(),
  ).data;
  const holdPath = `/api/v1/holds/${holdId}`;
  const releases: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE') {
      releases.push(new URL(request.url()).pathname);
    }
  });

  await page.goto('/showtimes/demo-showtime-01/seats');
  const held = page.getByRole('button', { name: 'Đã giữ ghế · Tiếp tục' });
  await expect(held).toBeVisible();
  const openPicker = page.getByRole('button', { name: 'Đổi suất khác' });
  const dialog = page.getByRole('dialog');

  await openPicker.click();
  await dialog.getByRole('button', { name: /19:30/ }).click();
  await expect(dialog).toBeHidden();
  expect(releases).toEqual([]);
  await expect(held).toBeVisible();

  await openPicker.click();
  await dialog.getByRole('button', { name: /21:45/ }).click();
  await dialog.getByRole('button', { name: 'Giữ suất hiện tại' }).click();
  await expect(page).toHaveURL(/\/showtimes\/demo-showtime-01\/seats$/);
  await expect(held).toBeVisible();

  await openPicker.click();
  await dialog.getByRole('button', { name: /21:45/ }).click();
  const confirm = dialog.getByRole('button', {
    name: 'Giải phóng ghế & đổi suất',
  });
  await expect(confirm).toBeVisible();
  expect(releases).toEqual([]);
  await confirm.click();
  await expect(page).toHaveURL(/\/showtimes\/demo-showtime-02\/seats$/);
  expect(releases).toEqual([holdPath]);
  expect((await page.request.get(holdPath)).status()).toBe(409);
});

test('đổi suất ngay khi chưa giữ ghế', async ({ page }) => {
  await page.route('**/api/v1/showtimes?*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(SWITCH_SHOWTIMES_PAYLOAD),
    });
  });

  await page.goto('/showtimes/demo-showtime-01/seats');
  await page.getByRole('button', { name: 'Đổi suất khác' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /21:45/ }).click();
  await expect(page).toHaveURL(/\/showtimes\/demo-showtime-02\/seats$/);
});
