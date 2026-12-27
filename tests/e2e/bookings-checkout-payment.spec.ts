import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { showtimeSeatsResponseSchema } from '@skycinema/contracts';
import { signPaymentCallback } from '@skycinema/contracts/payment-signature';
import { formatPrice } from '../../apps/web/src/lib/format';

const CORE_API_BASE =
  process.env.CORE_API_URL ?? 'http://localhost:3001/api/v1';
const CALLBACK_SECRET =
  process.env.PAYMENT_CALLBACK_SECRET ??
  'local-payment-callback-secret-change-me';

test.describe('Bookings End-to-End Weekly Flow (Spec 005)', () => {
  test('chọn ghế → giữ ghế → chọn combo → tạo đặt chỗ → tạo giao dịch → Core nhận callback → chi tiết vé & tra cứu', async ({
    page,
    request,
  }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, 'WebSocket');
    });
    // 1. Chọn ghế trên sơ đồ thật
    await page.goto('/showtimes/demo-showtime-01/seats');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Chọn ghế' }),
    ).toBeVisible();

    await page
      .getByRole('button', { name: 'Tăng số lượng vé Người lớn', exact: true })
      .click();
    const seatA8 = page.getByRole('button', { name: /Ghế A8/i });
    await expect(seatA8).toBeVisible();
    await seatA8.click();

    // 2. Giữ ghế theo hạn server và chuyển thẳng sang checkout
    await page.getByRole('button', { name: /Giữ ghế/i }).click();
    await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+$/i);

    // 3. Chọn combo & nhập thông tin khách → tạo đặt chỗ & tạo giao dịch qua Core proxy
    await expect(
      page.getByRole('heading', { level: 1, name: 'Combo và thông tin' }),
    ).toBeVisible();

    const addComboButtons = page.getByRole('button', {
      name: /Tăng số lượng/i,
    });
    if ((await addComboButtons.count()) > 0) {
      await addComboButtons.first().click();
    }

    await page.getByLabel(/Họ và tên/i).fill('Nguyễn Văn E2E');
    await page.getByLabel(/Email/i).fill('e2e.guest@skycinema.vn');
    await page.getByLabel(/Số điện thoại/i).fill('0901234567');

    await page.getByRole('button', { name: /Thanh toán/i }).click();
    await expect(page).toHaveURL(/\/payments\?bookingRef=SKC-/);

    const url = new URL(page.url());
    const bookingRef = url.searchParams.get('bookingRef');
    expect(bookingRef).toBeTruthy();

    // 4. Core nhận callback HMAC từ Payment & xác nhận đơn + phát hành 1 vé
    const lookupRes = await request.post(`${CORE_API_BASE}/bookings/lookup`, {
      data: { bookingCode: bookingRef, email: 'e2e.guest@skycinema.vn' },
    });
    expect(lookupRes.status()).toBe(200);
    const lookupJson = (await lookupRes.json()) as {
      data: { id: string; bookingCode: string; totalVnd: number };
    };

    const rawCallback = JSON.stringify({
      paymentTransactionId: randomUUID(),
      bookingRef: lookupJson.data.bookingCode,
      paymentEventId: `evt-e2e-${randomUUID()}`,
      status: 'succeeded',
      amountVnd: lookupJson.data.totalVnd,
      confirmedAtIso: new Date().toISOString(),
    });
    const sig = signPaymentCallback(
      rawCallback,
      Math.floor(Date.now() / 1000),
      CALLBACK_SECRET,
    );
    const cbRes = await request.post(
      `${CORE_API_BASE}/internal/bookings/payment-callback`,
      {
        headers: {
          'Content-Type': 'application/json',
          'X-Payment-Timestamp': sig.timestampHeader,
          'X-Payment-Signature': sig.signatureHeader,
        },
        data: rawCallback,
      },
    );
    expect(cbRes.status()).toBe(200);
    const cbJson = (await cbRes.json()) as {
      data: { outcome: string; bookingStatus: string };
    };
    expect(cbJson.data.outcome).toBe('confirmed');
    expect(cbJson.data.bookingStatus).toBe('confirmed');

    // 5. Tra cứu vé trên UI /lookup -> xem chi tiết vé thật
    await page.goto('/lookup');
    await page.getByLabel(/Mã đặt chỗ/i).fill(lookupJson.data.bookingCode);
    await page.getByLabel(/Email đặt vé/i).fill('e2e.guest@skycinema.vn');
    await page.getByRole('button', { name: /Tra cứu vé/i }).click();

    await expect(page.getByText(/Thông tin vé hợp lệ/i)).toBeVisible();
    await page.getByRole('link', { name: /Xem chi tiết vé/i }).click();
    await expect(page).toHaveURL(new RegExp(`/bookings/${lookupJson.data.id}`));
    await expect(page.getByText(/TKT-/)).toBeVisible();
  });
});

test('guest can retry a failed payment request without recreating the booking', async ({
  page,
}) => {
  let bookings = 0;
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      request.url().endsWith('/api/v1/bookings')
    )
      bookings++;
  });
  await page.route(
    '**/api/v1/bookings/*/payments',
    (route) =>
      route.fulfill({ status: 503, json: { code: 'PAYMENT_UNAVAILABLE' } }),
    { times: 1 },
  );
  await page.goto('/showtimes/demo-showtime-01/seats');
  await page
    .getByRole('button', { name: 'Tăng số lượng vé Người lớn', exact: true })
    .click();
  await page.getByRole('button', { name: /Ghế A7,/ }).click();
  await page.getByRole('button', { name: /Giữ ghế/i }).click();
  await page.getByLabel(/Họ và tên/i).fill('Khách kiểm thử');
  await page.getByLabel(/Email/i).fill('retry@example.com');
  await page.getByLabel(/Số điện thoại/i).fill('0901234567');
  const submit = page.getByRole('button', { name: /Thanh toán/i });
  await submit.click();
  const order = page.getByRole('link', { name: /Xem đơn SKC-/ });
  await expect(order).toBeVisible();
  const code = (await order.innerText()).split(' ').at(-1)!;
  await submit.click();
  await expect(page).toHaveURL(new RegExp('/payments\\?bookingRef=' + code));
  expect(bookings).toBe(1);
});

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 360, height: 800 },
]) {
  test(`khách đổi ghế từ checkout ở chiều rộng ${viewport.width}px`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize(viewport);
    const showtimePath = '/showtimes/demo-showtime-01';
    const seatsUrl = `${CORE_API_BASE}${showtimePath}/seats`;
    const holdsUrl = `${CORE_API_BASE}${showtimePath}/holds`;
    const seat = (code: string) =>
      page.getByRole('button', { name: new RegExp(`^Ghế ${code}(?: VIP)?,`) });
    const summary = page.getByRole('complementary', {
      name: 'Tóm tắt đặt chỗ',
    });
    const confirm = page
      .getByRole('button', { name: 'Xác nhận đổi ghế', exact: true })
      .filter({ visible: true })
      .last();
    const goToCheckout = page
      .getByRole('button', {
        name: /^(Giữ ghế & Tiếp tục|Đã giữ ghế · Tiếp tục|Tiếp tục)$/,
      })
      .filter({ visible: true })
      .last();
    const getMap = async () =>
      showtimeSeatsResponseSchema.parse(
        await (await page.request.get(seatsUrl)).json(),
      ).data;
    let competingHoldId: string | undefined;

    try {
      await page.goto(`${showtimePath}/seats`);
      const { seats } = await getMap();
      const seatData = (code: string) =>
        seats.find((item) => item.code === code)!;
      const price = (code: string) => seatData(code).priceVnd;
      const increase = page.getByRole('button', {
        name: 'Tăng số lượng vé Người lớn',
        exact: true,
      });
      await increase.click();
      await increase.click();
      await seat('C2').click();
      await seat('C3').click();
      await goToCheckout.click();
      await expect(
        page.getByRole('heading', { name: 'Combo và thông tin', exact: true }),
      ).toBeVisible();
      const checkoutUrl = page.url();
      const initialHold = (await getMap()).activeHold;
      expect(initialHold).toBeTruthy();

      await page.goBack();
      await expect(seat('C2')).toHaveAttribute('aria-pressed', 'true');
      await expect(seat('C3')).toHaveAttribute('aria-pressed', 'true');
      await expect(
        summary.getByText(formatPrice(price('C2') + price('C3')), {
          exact: true,
        }),
      ).toBeVisible();
      await goToCheckout.click();
      await expect(page).toHaveURL(checkoutUrl);
      expect((await getMap()).activeHold).toEqual(initialHold);
      await page
        .getByRole('link', { name: 'Quay lại chọn ghế' })
        .first()
        .click();

      await seat('C2').click();
      await expect(seat('C2')).toHaveAccessibleName(/Bạn đang giữ/);
      await expect(seat('C2')).toHaveClass(/border-highlight/);
      await expect(seat('C2')).toHaveAttribute('aria-pressed', 'false');
      await expect(
        summary.getByText(formatPrice(price('C3')), { exact: true }).last(),
      ).toBeVisible();
      await expect(confirm).toBeDisabled();
      await seat('C2').click();
      await expect(seat('C2')).toHaveAttribute('aria-pressed', 'true');
      await seat('C2').click();
      await summary.getByRole('button', { name: 'Bỏ chọn ghế C3' }).click();
      await expect(seat('C3')).toHaveAccessibleName(/Bạn đang giữ/);
      await expect(
        summary.getByText(formatPrice(0), { exact: true }),
      ).toBeVisible();
      await expect(confirm).toBeDisabled();
      await seat('D3').click();
      await seat('D2').click();
      await expect(summary.getByText('2 / 8 chỗ')).toBeVisible();
      await expect(
        summary.getByText(formatPrice(price('D2') + price('D3')), {
          exact: true,
        }),
      ).toBeVisible();
      if (viewport.width === 360) {
        const mobileTotal = page
          .getByText(formatPrice(price('D2') + price('D3')), { exact: true })
          .last();
        await expect(mobileTotal).toBeInViewport();
        expect(
          await mobileTotal.evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(0);
        await expect(confirm).toBeInViewport({ ratio: 1 });
      }

      await page.route(
        `**${showtimePath}/holds`,
        async (route) => {
          const competingHold = await request.post(holdsUrl, {
            data: { seatIds: [seatData('D2').id] },
          });
          expect(competingHold.ok()).toBeTruthy();
          competingHoldId = (await competingHold.json()).data.holdId;
          await route.continue();
        },
        { times: 1 },
      );
      const rejection = page.waitForResponse((response) =>
        response.url().endsWith(`${showtimePath}/holds`),
      );
      await confirm.click();
      expect((await rejection).status()).toBe(409);
      await expect(seat('D2')).toHaveAttribute('aria-pressed', 'false');
      await expect(seat('C2')).toHaveAccessibleName(/Bạn đang giữ/);
      await expect(seat('C3')).toHaveAccessibleName(/Bạn đang giữ/);
      expect((await getMap()).activeHold).toEqual(initialHold);

      expect(
        (
          await request.delete(`${CORE_API_BASE}/holds/${competingHoldId}`)
        ).ok(),
      ).toBeTruthy();
      competingHoldId = undefined;
      await page.getByRole('button', { name: 'Làm mới sơ đồ' }).click();
      await seat('D2').click();
      await confirm.click();
      await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]+$/i);
      expect(page.url()).not.toBe(checkoutUrl);
      await page.goBack();
      await expect(seat('D2')).toHaveAttribute('aria-pressed', 'true');
      await expect(seat('D3')).toHaveAttribute('aria-pressed', 'true');
      await expect(seat('C2')).toHaveAccessibleName(/Trống/);
      await expect(seat('C3')).toHaveAccessibleName(/Trống/);
      expect((await getMap()).activeHold?.seatIds.sort()).toEqual(
        [seatData('D2').id, seatData('D3').id].sort(),
      );
      await page
        .getByRole('button', { name: /^(Giải phóng ghế đang giữ|Bỏ giữ)$/ })
        .filter({ visible: true })
        .last()
        .click();
      await expect(seat('D2')).toHaveAccessibleName(/Trống/);
      await expect(seat('D3')).toHaveAccessibleName(/Trống/);
    } finally {
      if (competingHoldId) {
        await request.delete(`${CORE_API_BASE}/holds/${competingHoldId}`);
      }
      const activeHold = (await getMap()).activeHold;
      if (activeHold)
        await page.request.delete(
          `${CORE_API_BASE}/holds/${activeHold.holdId}`,
        );
    }
  });
}
