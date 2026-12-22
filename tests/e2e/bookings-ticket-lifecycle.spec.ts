import { expect, test } from '@playwright/test';

const SHOWTIME_ID = 'st-e2e-lifecycle';
const CINEMA_ID = '11111111-1111-4111-8111-111111111111';
const STAFF_USER = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'staff@skycinema.vn',
  fullName: 'Nhân viên soát vé',
  phone: null,
  role: 'staff',
  status: 'active',
  cinemaIds: [CINEMA_ID],
  emailVerifiedAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
};

const STAFF_SHOWTIMES = [
  {
    showtimeId: SHOWTIME_ID,
    cinemaId: CINEMA_ID,
    cinemaName: 'SkyCinema Nguyễn Trãi',
    roomName: 'Phòng 01',
    movieTitle: 'Interstellar',
    startsAtIso: new Date(Date.now() + 2 * 3600_000).toISOString(),
  },
];

async function mockStaffAuth(page: import('@playwright/test').Page) {
  await page.route('**/api/v1/auth/refresh', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          accessToken: 'staff-e2e-token',
          expiresInSeconds: 900,
          user: STAFF_USER,
        },
      }),
    });
  });
  await page.route('**/api/v1/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { user: STAFF_USER } }),
    });
  });
}

test.describe('Ticket Lifecycle: Paid Order, Audience Privacy & Check-In (T033, T052)', () => {
  test('shows multi-admission tickets and QR codes on booking detail', async ({
    page,
  }) => {
    const bookingId = '44444444-4444-4444-8444-444444444444';
    const now = new Date().toISOString();

    await page.route(`**/api/v1/bookings/${bookingId}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            id: bookingId,
            bookingCode: 'SKC-E2E-MULTI',
            status: 'confirmed',
            visibility: 'full',
            showtime: {
              showtimeId: SHOWTIME_ID,
              movieId: 'movie-1',
              movieTitle: 'Interstellar',
              ageRating: 'T13',
              formatLabel: '2D',
              cinemaId: 'cinema-01',
              cinemaName: 'SkyCinema Nguyễn Trãi',
              roomName: 'Phòng 01',
              startsAtIso: new Date(Date.now() + 3 * 3600_000).toISOString(),
            },
            seats: [
              {
                seatId: 'seat-A1',
                seatCode: 'A1',
                seatType: 'standard',
                seatCount: 1,
                unitPriceVnd: 75_000,
              },
              {
                seatId: 'seat-H1-H2',
                seatCode: 'H1-H2',
                seatType: 'couple',
                seatCount: 2,
                unitPriceVnd: 150_000,
              },
            ],
            combos: [],
            seatsSubtotalVnd: 225_000,
            combosSubtotalVnd: 0,
            totalVnd: 225_000,
            holdExpiresAtIso: now,
            confirmedAtIso: now,
            cancelledAtIso: null,
            expiredAtIso: null,
            serverNowIso: now,
            createdAtIso: now,
            canSimulatePayment: false,
            paymentTransactionRef: 'tx-e2e-1',
            customer: {
              name: 'Nguyễn An',
              email: 'an@example.com',
              phone: '0901234567',
              nameMasked: 'N*** A***',
              emailMasked: 'a***@example.com',
              phoneMasked: '090***4567',
            },
            tickets: [
              {
                ticketCode: 'SKC-E2E-T1',
                seatCode: 'A1',
                qrPayload: '{"v":1,"ticketCode":"SKC-E2E-T1"}',
                status: 'valid',
                issuedAtIso: now,
              },
              {
                ticketCode: 'SKC-E2E-T2',
                seatCode: 'H1-H2',
                qrPayload: '{"v":1,"ticketCode":"SKC-E2E-T2"}',
                status: 'valid',
                issuedAtIso: now,
              },
              {
                ticketCode: 'SKC-E2E-T3',
                seatCode: 'H1-H2',
                qrPayload: '{"v":1,"ticketCode":"SKC-E2E-T3"}',
                status: 'valid',
                issuedAtIso: now,
              },
            ],
            ticket: {
              ticketCode: 'SKC-E2E-T1',
              seatCode: 'A1',
              qrPayload: '{"v":1,"ticketCode":"SKC-E2E-T1"}',
              status: 'valid',
              issuedAtIso: now,
            },
            statusHistory: [],
            refundStatus: 'none',
            refundAmountVnd: 0,
          },
        }),
      });
    });

    await page.goto(`/bookings/${bookingId}`);
    await expect(page.getByText('SKC-E2E-T1').first()).toBeVisible();
    await expect(page.getByText('SKC-E2E-T2').first()).toBeVisible();
    await expect(page.getByText('SKC-E2E-T3').first()).toBeVisible();
  });

  test('staff views privacy-safe audience list, validates without consuming, confirms check-in, and rejects replay/voided', async ({
    page,
  }) => {
    await mockStaffAuth(page);
    const audience = [
      {
        ticketCode: 'SKC-AUD-001',
        bookingCode: 'SKC-B-001',
        customerName: 'Nguyễn An',
        seatCodes: ['A1'],
        ticketStatus: 'valid',
        checkInStatus: 'not_checked_in',
        checkedInAtIso: null,
      },
      {
        ticketCode: 'SKC-AUD-002',
        bookingCode: 'SKC-B-002',
        customerName: 'Trần Bình',
        seatCodes: ['H1-H2'],
        ticketStatus: 'voided',
        checkInStatus: 'not_checked_in',
        checkedInAtIso: null,
      },
    ];

    await page.route('**/api/v1/staff/showtimes', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: STAFF_SHOWTIMES }),
      });
    });

    await page.route(
      `**/api/v1/staff/showtimes/${SHOWTIME_ID}/audience`,
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: audience }),
        });
      },
    );

    await page.route(
      `**/api/v1/staff/showtimes/${SHOWTIME_ID}/tickets/validate`,
      async (route) => {
        const body = route.request().postDataJSON() as { ticketCode: string };
        if (body.ticketCode === 'SKC-AUD-001') {
          const item = audience[0]!;
          if (item.ticketStatus === 'used') {
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({
                data: {
                  valid: false,
                  reasonCode: 'ALREADY_USED',
                  ticket: {
                    ticketCode: item.ticketCode,
                    bookingCode: item.bookingCode,
                    customerName: item.customerName,
                    seatCodes: item.seatCodes,
                    ticketStatus: item.ticketStatus,
                  },
                },
              }),
            });
            return;
          }
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              data: {
                valid: true,
                reasonCode: null,
                ticket: {
                  ticketCode: item.ticketCode,
                  bookingCode: item.bookingCode,
                  customerName: item.customerName,
                  seatCodes: item.seatCodes,
                  ticketStatus: item.ticketStatus,
                },
              },
            }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              valid: false,
              reasonCode: 'TICKET_VOIDED',
              ticket: {
                ticketCode: 'SKC-AUD-002',
                bookingCode: 'SKC-B-002',
                customerName: 'Trần Bình',
                seatCodes: ['H1-H2'],
                ticketStatus: 'voided',
              },
            },
          }),
        });
      },
    );

    await page.route(
      `**/api/v1/staff/showtimes/${SHOWTIME_ID}/check-ins`,
      async (route) => {
        audience[0]!.ticketStatus = 'used';
        audience[0]!.checkInStatus = 'checked_in';
        audience[0]!.checkedInAtIso = new Date().toISOString();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              ticketCode: 'SKC-AUD-001',
              bookingCode: 'SKC-B-001',
              seatCodes: ['A1'],
              checkInStatus: 'checked_in',
              checkedInAtIso: audience[0]!.checkedInAtIso,
            },
          }),
        });
      },
    );

    // 1. Privacy-safe audience list
    await page.goto(`/admin/showtimes/${SHOWTIME_ID}/audience`);
    await expect(page.getByRole('cell', { name: 'SKC-AUD-001' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Nguyễn An' })).toBeVisible();
    const content = await page.content();
    expect(content).not.toContain('an@example.com');
    expect(content).not.toContain('0901234567');

    // 2. Manual validate -> confirm check-in
    await page.goto('/admin/check-in');
    const codeInput = page.getByRole('textbox', { name: 'Mã vé' });
    await codeInput.fill('SKC-AUD-001');
    await page.getByRole('button', { name: /Kiểm tra vé/i }).click();
    await expect(page.getByText(/Vé hợp lệ/i)).toBeVisible();

    await page.getByRole('button', { name: /Xác nhận check-in/i }).click();
    await expect(
      page.getByText(/Check-in thành công|đã được check-in/i).first(),
    ).toBeVisible();

    // 3. Replay check rejected
    await codeInput.fill('SKC-AUD-001');
    await page.getByRole('button', { name: /Kiểm tra vé/i }).click();
    await expect(
      page.getByText(/đã được check-in|ALREADY_USED/i).first(),
    ).toBeVisible();

    // 4. Voided ticket rejected
    await codeInput.fill('SKC-AUD-002');
    await page.getByRole('button', { name: /Kiểm tra vé/i }).click();
    await expect(
      page.getByText(/vô hiệu|hủy|TICKET_VOIDED/i).first(),
    ).toBeVisible();
  });
});
