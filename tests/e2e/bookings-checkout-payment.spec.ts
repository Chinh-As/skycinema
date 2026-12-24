import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { signPaymentCallback } from '@skycinema/contracts/payment-signature';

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

    await page.getByRole('button', { name: '1', exact: true }).click();
    const seatA8 = page.getByRole('button', { name: /Ghế A8/i });
    await expect(seatA8).toBeVisible();
    await seatA8.click();

    // 2. Giữ ghế theo hạn server và tiếp tục sang checkout
    await page.getByRole('button', { name: /Giữ ghế/i }).click();
    await expect(page.getByText(/Đã giữ ghế A8/i)).toBeVisible();

    await page.getByRole('button', { name: /Tiếp tục Combo/i }).click();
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
