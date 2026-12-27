import { expect, test } from '@playwright/test';

const SHOWTIME_ID = '11111111-1111-4111-8111-111111111111';
const HOLD_ID = '22222222-2222-4222-8222-222222222222';
const BOOKING_ID = '33333333-3333-4333-8333-333333333333';
const BOOKING_CODE = 'SKC-20261220-REAL1';

test.describe('Spec 007 Real Seat Map, Hold, Booking & Ticket Lookup Flow', () => {
  test('renders real seat map with unavailable seat, holds seat, creates guest booking, and looks up ticket', async ({
    page,
  }) => {
    let held = false;
    const holdExpiresAtIso = new Date(Date.now() + 5 * 60_000).toISOString();

    await page.route(
      `**/api/v1/showtimes/${SHOWTIME_ID}/seats`,
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              showtimeId: SHOWTIME_ID,
              movieId: 'movie-1',
              movieTitle: 'Đào, Phở và Piano',
              ageRating: 'T13',
              formatLabel: '2D Phụ đề',
              durationMinutes: 100,
              cinemaId: 'cinema-1',
              cinemaName: 'SkyCinema Nguyễn Trãi',
              roomName: 'Phòng 03',
              startsAtIso: new Date(
                Date.now() + 24 * 60 * 60_000,
              ).toISOString(),
              onlineBookingClosed: false,
              serverNowIso: new Date().toISOString(),
              layoutSource: 'cinemas_api',
              rows: ['A'],
              seats: [
                {
                  id: 'seat-A1',
                  code: 'A1',
                  row: 'A',
                  col: 1,
                  type: 'standard',
                  priceVnd: 75_000,
                  seatCount: 1,
                  isAvailable: true,
                  status: held ? 'held_by_me' : 'available',
                },
                {
                  id: 'seat-A2',
                  code: 'A2',
                  row: 'A',
                  col: 2,
                  type: 'standard',
                  priceVnd: 75_000,
                  seatCount: 1,
                  isAvailable: false,
                  status: 'unavailable',
                },
              ],
              activeHold: held
                ? {
                    holdId: HOLD_ID,
                    showtimeId: SHOWTIME_ID,
                    seatIds: ['seat-A1'],
                    expiresAtIso: holdExpiresAtIso,
                    subtotalVnd: 75_000,
                  }
                : null,
            },
          }),
        });
      },
    );

    await page.route(
      `**/api/v1/showtimes/${SHOWTIME_ID}/holds`,
      async (route) => {
        held = true;
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              holdId: HOLD_ID,
              showtimeId: SHOWTIME_ID,
              seatIds: ['seat-A1'],
              seatCodes: ['A1'],
              expiresAtIso: holdExpiresAtIso,
              serverNowIso: new Date().toISOString(),
              subtotalVnd: 75_000,
            },
          }),
        });
      },
    );

    await page.route(`**/api/v1/holds/${HOLD_ID}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            holdId: HOLD_ID,
            showtimeId: SHOWTIME_ID,
            movieId: 'movie-1',
            movieTitle: 'Đào, Phở và Piano',
            ageRating: 'T13',
            formatLabel: '2D Phụ đề',
            cinemaId: 'cinema-1',
            cinemaName: 'SkyCinema Nguyễn Trãi',
            roomName: 'Phòng 03',
            startsAtIso: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
            seats: [
              {
                id: 'seat-A1',
                code: 'A1',
                type: 'standard',
                seatCount: 1,
                unitPriceVnd: 75_000,
              },
            ],
            seatsSubtotalVnd: 75_000,
            expiresAtIso: holdExpiresAtIso,
            serverNowIso: new Date().toISOString(),
          },
        }),
      });
    });

    await page.route('**/api/v1/bookings/lookup', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: BOOKING_ID,
            bookingCode: BOOKING_CODE,
            status: 'confirmed',
            showtimeId: SHOWTIME_ID,
            movieTitle: 'Đào, Phở và Piano',
            cinemaName: 'SkyCinema Nguyễn Trãi',
            roomName: 'Phòng 03',
            startsAtIso: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
            seatCodes: ['A1'],
            totalVnd: 75_000,
            holdExpiresAtIso: new Date(Date.now() + 5 * 60_000).toISOString(),
            customerNameMasked: 'N*** A***',
            customerEmailMasked: 'an***@skycinema.vn',
            customerPhoneMasked: '090***4567',
          },
        }),
      });
    });

    await page.goto(`/showtimes/${SHOWTIME_ID}/seats`);
    await expect(
      page.getByRole('heading', { name: 'Đào, Phở và Piano' }),
    ).toBeVisible();

    // Unavailable seat A2 is disabled in-place
    const unavailableBtn = page.getByRole('button', {
      name: /Ghế A2.*Không khả dụng/i,
    });
    await expect(unavailableBtn).toBeDisabled();

    // Select A1 and create hold -> redirects directly to /checkout/:holdId
    await page
      .getByRole('button', { name: 'Tăng số lượng vé Ghế thường' })
      .click();
    await page.getByRole('button', { name: /Ghế A1.*Trống/i }).click();
    await page.getByRole('button', { name: /Giữ ghế/i }).click();
    await expect(page).toHaveURL(new RegExp(`/checkout/${HOLD_ID}$`));
    await expect(page.getByText('Thời gian giữ ghế còn lại')).toBeVisible();

    // Lookup ticket by code + email
    await page.goto('/lookup');
    await page.getByLabel(/Mã đặt chỗ/i).fill(BOOKING_CODE);
    await page.getByLabel(/Email đặt vé/i).fill('an@skycinema.vn');
    await page.getByRole('button', { name: /Tra cứu vé/i }).click();
    await expect(page.getByText(BOOKING_CODE)).toBeVisible();
    await expect(page.getByText('Thông tin vé hợp lệ')).toBeVisible();
  });
});
