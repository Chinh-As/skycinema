import { expect, test } from '@playwright/test';
import {
  createSeatHoldResponseSchema,
  scheduleListSchema,
  showtimeSeatsResponseSchema,
} from '@skycinema/contracts';

async function loadTwoLiveShowtimes(
  request: import('@playwright/test').APIRequestContext,
) {
  const res = await request.get('/api/v1/showtimes?page=1&pageSize=20');
  expect(res.status()).toBe(200);
  const items = scheduleListSchema
    .parse(await res.json())
    .data.filter((s) => !s.onlineBookingClosed);
  expect(items.length).toBeGreaterThanOrEqual(2);
  const first = items[0]!;
  const second = items.find(
    (s) => s.id !== first.id && s.movieId === first.movieId,
  );
  expect(second).toBeDefined();
  return [first, second!] as const;
}

test('chỉ giải phóng ghế sau khi xác nhận đổi sang suất khác (API thật, không mock)', async ({
  page,
}) => {
  const [first, second] = await loadTwoLiveShowtimes(page.request);

  const seatsRes = await page.request.get(
    `/api/v1/showtimes/${first.id}/seats`,
  );
  expect(seatsRes.status()).toBe(200);
  const firstAvailable = showtimeSeatsResponseSchema
    .parse(await seatsRes.json())
    .data.seats.find((s) => s.status === 'available' && s.type !== 'couple');
  expect(firstAvailable).toBeDefined();

  const response = await page.request.post(
    `/api/v1/showtimes/${first.id}/holds`,
    { data: { seatIds: [firstAvailable!.id] } },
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

  await page.goto(`/showtimes/${first.id}/seats`);
  const held = page.getByRole('button', { name: 'Đã giữ ghế · Tiếp tục' });
  await expect(held).toBeVisible();
  const openPicker = page.getByRole('button', { name: 'Đổi suất khác' });
  const dialog = page.getByRole('dialog');

  const secondTime = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(second.startsAtIso));

  await openPicker.click();
  await dialog
    .getByRole('button', { name: new RegExp(secondTime) })
    .first()
    .click();
  await dialog.getByRole('button', { name: 'Giữ suất hiện tại' }).click();
  await expect(page).toHaveURL(new RegExp(`/showtimes/${first.id}/seats$`));
  await expect(held).toBeVisible();

  await openPicker.click();
  await dialog
    .getByRole('button', { name: new RegExp(secondTime) })
    .first()
    .click();
  const confirm = dialog.getByRole('button', {
    name: 'Giải phóng ghế & đổi suất',
  });
  await expect(confirm).toBeVisible();
  expect(releases).toEqual([]);
  await confirm.click();
  await expect(page).toHaveURL(/\/showtimes\/[^/]+\/seats$/);
  expect(releases).toEqual([holdPath]);
  expect((await page.request.get(holdPath)).status()).toBe(409);
});

test('đổi suất ngay khi chưa giữ ghế (API thật, không mock)', async ({
  page,
}) => {
  const [first, second] = await loadTwoLiveShowtimes(page.request);
  await page.goto(`/showtimes/${first.id}/seats`);
  await page.getByRole('button', { name: 'Đổi suất khác' }).click();
  const secondTime = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(second.startsAtIso));
  await page
    .getByRole('dialog')
    .getByRole('button', { name: new RegExp(secondTime) })
    .first()
    .click();
  await expect(page).toHaveURL(/\/showtimes\/[^/]+\/seats$/);
});
