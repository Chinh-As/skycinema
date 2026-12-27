import { expect, test } from '@playwright/test';
import type { ScheduleItem } from '../../packages/contracts/src/scheduling';

const LONG_TITLE =
  'Chúa Tể Của Những Chiếc Nhẫn: Sự Trở Lại Của Nhà Vua Phiên Bản Mở Rộng';
const cinema = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'SkyCinema Hải Châu',
};
const showtime: ScheduleItem = {
  id: '00000000-0000-4000-8000-000000000002',
  movieId: '00000000-0000-4000-8000-000000000003',
  roomId: '00000000-0000-4000-8000-000000000004',
  cinemaId: cinema.id,
  cinemaName: cinema.name,
  roomName: 'Phòng 02',
  movieTitle: LONG_TITLE,
  ageRating: 'T13',
  durationMinutes: 201,
  posterUrl: null,
  format: '2D',
  startsAtIso: '2027-01-01T01:00:00.000Z',
  endsAtIso: '2027-01-01T04:21:00.000Z',
  status: 'on_sale',
  minPriceVnd: 75000,
  onlineBookingClosed: false,
  capacityAtSale: 80,
  prices: { adult: 75000 },
};

for (const width of [320, 390, 768, 1024, 1280]) {
  test(`Đặt vé nhanh giữ nút Chọn ghế trong khung ở ${width}px`, async ({
    page,
  }) => {
    await page.route('**/api/v1/movies/showtime-options', (route) =>
      route.fulfill({
        json: { data: { dates: [], cinemas: [cinema], movies: [] } },
      }),
    );
    await page.route('**/api/v1/movies/seat-availability?*', (route) =>
      route.fulfill({ json: { data: [] } }),
    );
    await page.route('**/api/v1/showtimes?*', (route) =>
      route.fulfill({
        json: {
          data: [showtime],
          pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
        },
      }),
    );
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');

    const booking = page.getByRole('region', { name: 'Đặt vé nhanh' });
    await booking.getByRole('combobox', { name: 'Rạp' }).click();
    await booking.getByRole('option', { name: cinema.name }).click();
    await booking.getByRole('option', { name: LONG_TITLE }).click();
    await booking.getByRole('option', { name: /08:00/ }).click();
    await expect(booking.getByRole('combobox', { name: 'Phim' })).toContainText(
      LONG_TITLE,
    );

    const submit = booking.getByRole('button', { name: 'Chọn ghế' });
    const frame = await booking.locator('form').boundingBox();
    const button = await submit.boundingBox();
    expect(button!.x).toBeGreaterThan(frame!.x);
    expect(button!.x + button!.width).toBeLessThan(frame!.x + frame!.width);
    await submit.click();
    await expect(page).toHaveURL(`/showtimes/${showtime.id}/seats`);
  });
}
