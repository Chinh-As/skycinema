import { fork } from 'node:child_process';
import { once } from 'node:events';
import { test, expect, type APIResponse } from '@playwright/test';
import {
  paymentTransactionResponseSchema,
  bookingDetailResponseSchema,
  createSeatHoldResponseSchema,
  scheduleResponseSchema,
  reportsSummaryResponseSchema,
  showtimeSeatsResponseSchema,
} from '@skycinema/contracts';

test('manager opens a new show, customer pays, staff checks in, manager completes and verifies reports', async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    !process.env.CINEMAS_TEST_DATABASE_URL ||
      !process.env.PAYMENT_TEST_DATABASE_URL,
    'Requires PostgreSQL test databases for Core and Payment',
  );
  test.setTimeout(90000);
  const child = fork('tests/helpers/cinema-operations-server.ts', [], {
    execArgv: ['--import', 'tsx'],
    env: { ...process.env, CORS_ORIGIN: new URL(baseURL!).origin },
  });
  const exit = once(child, 'exit');
  try {
    const [base] = await Promise.race([
      once(child, 'message'),
      exit.then(() => {
        throw new Error('Test services stopped before startup');
      }),
    ]);
    const api = base + '/api/v1';
    async function json(res: APIResponse) {
      expect(res.ok(), res.url() + ' HTTP ' + res.status()).toBeTruthy();
      return res.json();
    }
    async function login(role: string) {
      const result = await json(
        await request.post(api + '/auth/login', {
          data: { email: role + '@skycinema.demo', password: 'SkyCinema@2026' },
        }),
      );
      return { Authorization: 'Bearer ' + result.data.accessToken };
    }
    // Forward the actual web client to this run's isolated Core.
    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url());
      await route.fulfill({
        response: await route.fetch({ url: base + url.pathname + url.search }),
      });
    });
    const cinemaId = '00000000-0000-4000-8000-000000000401';
    const prices = {
      adult: 82000,
      adultCouple: 160000,
      student: 65000,
      studentCouple: 120000,
    };
    async function openAs(role: string, path: string) {
      await page.context().clearCookies();
      await page.goto(path);
      await page.locator('#login-email').fill(role + '@skycinema.demo');
      await page.locator('#login-password').fill('SkyCinema@2026');
      await page
        .getByRole('button', { name: 'Đăng nhập', exact: true })
        .click();
    }
    await openAs('admin', '/admin/pricing');
    const configure = page.getByRole('button', {
      name: 'Thiết lập giá mặc định',
    });
    await configure.click();
    await page.getByLabel('Người lớn (VND)').fill(String(prices.adult));
    await page
      .getByLabel('Người lớn đôi (VND)')
      .fill(String(prices.adultCouple));
    await page.getByLabel('HSSV-U22 (VND)').fill(String(prices.student));
    await page
      .getByLabel('HSSV-U22 đôi (VND)')
      .fill(String(prices.studentCouple));
    await page.getByRole('button', { name: 'Lưu giá mặc định' }).click();
    await expect(configure).toBeVisible();
    const day = (offset: number) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
        Date.now() + offset * 86400000,
      );
    const date = day(1);
    const from = day(0);
    await openAs('manager', '/admin/showtimes');
    await page.getByRole('button', { name: 'Tạo suất chiếu' }).click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByLabel('Phim')
      .selectOption('00000000-0000-4000-8000-000000000301');
    await dialog
      .getByLabel('Phòng chiếu')
      .selectOption('00000000-0000-4000-8000-000000000501');
    await dialog.getByLabel('Giờ bắt đầu').fill(date + 'T18:00');
    const created = page.waitForResponse(
      (r) =>
        r.url().endsWith('/admin/showtimes') && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Lưu' }).click();
    const show = scheduleResponseSchema.parse(
      await (await created).json(),
    ).data;
    expect(show.prices).toEqual(prices);
    await page.getByRole('button', { name: 'Mở bán', exact: true }).click();
    await dialog.getByRole('button', { name: 'Xác nhận' }).click();
    await expect(page.getByRole('article')).toContainText('Đang mở bán');
    const headers = await login('customer');
    const showUrl = api + '/showtimes/' + show.id;
    const seats = showtimeSeatsResponseSchema.parse(
      await json(await request.get(showUrl + '/seats', { headers })),
    ).data.seats;
    const seat = seats.find((s) => s.code === 'A1')!;
    const hold = createSeatHoldResponseSchema.parse(
      await json(
        await request.post(showUrl + '/holds', {
          headers,
          data: { seatIds: [seat.id] },
        }),
      ),
    ).data;
    const booking = bookingDetailResponseSchema.parse(
      await json(
        await request.post(api + '/bookings', {
          headers,
          data: {
            holdId: hold.holdId,
            customerName: 'Khách kiểm thử',
            customerEmail: 'customer@skycinema.demo',
            customerPhone: '0901000004',
            combos: [],
          },
        }),
      ),
    ).data;
    const bookingUrl = api + '/bookings/' + booking.id;
    const read = async () =>
      bookingDetailResponseSchema.parse(
        await json(await request.get(bookingUrl, { headers })),
      ).data;
    expect((await read()).canSimulatePayment).toBe(false);
    const tx = paymentTransactionResponseSchema.parse(
      await json(await request.post(bookingUrl + '/payments', { headers })),
    ).data;
    expect(tx.amountVnd).toBe(prices.adult);
    expect((await read()).canSimulatePayment).toBe(true);
    expect(
      (
        await request.post(
          bookingUrl + '/payments/' + tx.paymentTransactionId + '/simulate',
          { headers, data: { status: 'succeeded' } },
        )
      ).status(),
    ).toBe(202);
    await expect
      .poll(async () => (await read()).status, { timeout: 12000 })
      .toBe('confirmed');
    const confirmed = await read();
    expect(confirmed.canSimulatePayment).toBe(false);
    const ticketCode = confirmed.tickets![0].ticketCode;
    const staff = await login('staff');
    const check = () =>
      request.post(api + '/staff/showtimes/' + show.id + '/check-ins', {
        headers: staff,
        data: { ticketCode },
      });
    expect((await check()).status()).toBe(200);
    expect((await check()).status()).toBe(409);
    for (const [time, status] of [
      [show.startsAtIso, 'started'],
      [show.endsAtIso, 'completed'],
    ]) {
      const advanced = once(child, 'message');
      child.send(Date.parse(time));
      await advanced;
      const result = await json(
        await request.patch(api + '/admin/showtimes/' + show.id, {
          headers: await login('manager'),
          data: { status },
        }),
      );
      expect(result.data.status).toBe(status);
    }
    await openAs(
      'admin',
      '/admin/rooms/' + show.roomId + '/seats?cinemaId=' + cinemaId,
    );
    await page
      .getByRole('button', { name: 'Sửa sức chứa và trạng thái ghế' })
      .click();
    await expect(page.getByLabel('Sức chứa (chỗ)')).toHaveValue('10');
    await expect(
      page.getByRole('button', { name: 'Bảo trì', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: /Hàng A, ô 1,/ }).click();
    await page.getByRole('button', { name: 'Lưu sơ đồ' }).click();
    await dialog.getByRole('button', { name: 'Xác nhận' }).click();
    await expect(page.getByText('Mở bán được 9 chỗ')).toBeVisible();
    const summary = await json(
      await request.get(api + '/admin/reports/summary', {
        headers: await login('manager'),
        params: { from, to: date, cinemaId },
      }),
    );
    expect(reportsSummaryResponseSchema.parse(summary).data.kpis).toMatchObject(
      { ticketsSold: 1, revenueVnd: prices.adult, occupancyRatePct: 10 },
    );
  } finally {
    if (child.connected) child.disconnect();
    const [code] = await exit;
    expect(code).toBe(0);
  }
});
