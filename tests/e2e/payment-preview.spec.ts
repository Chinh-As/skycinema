import { test, expect } from '@playwright/test';

test('payment preview confirms without API calls and persists a sample result', async ({
  page,
}) => {
  const paymentRequests: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    const isAllowedAuthRefresh =
      request.method() === 'POST' && pathname === '/api/v1/auth/refresh';
    if (pathname.startsWith('/api/') && !isAllowedAuthRefresh) {
      paymentRequests.push(`${request.method()} ${request.url()}`);
    }
  });
  await page.goto('/payments?bookingRef=SKY-DEMO-0001');
  await expect(page.getByText('Bản xem trước · Dữ liệu mẫu')).toBeVisible();
  await page
    .getByRole('button', { name: 'Mô phỏng thanh toán thành công' })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Xác nhận kết quả mẫu' })
    .click();
  await expect(page).toHaveURL(/\/payments\/result\?bookingRef=SKY-DEMO-0001$/);
  await expect(
    page.getByRole('heading', { name: 'Thanh toán mô phỏng thành công' }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Thanh toán mô phỏng thành công' }),
  ).toBeVisible();
  for (const [name, heading] of [
    ['Thất bại', 'Thanh toán mô phỏng thất bại'],
    ['Hết hạn', 'Phiên thanh toán mẫu đã hết hạn'],
    ['Chờ thanh toán', 'Đang chờ thanh toán'],
  ]) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(
      page.getByRole('heading', { name: heading, exact: true }),
    ).toBeVisible();
  }
  expect(paymentRequests).toEqual([]);
});

test('result URL cannot assert success without a saved preview', async ({
  page,
}) => {
  await page.goto('/payments/result?bookingRef=SKY-DEMO-0001&status=succeeded');
  await expect(
    page.getByRole('heading', { name: 'Chưa có kết quả thanh toán mẫu' }),
  ).toBeVisible();
});

for (const width of [360, 768, 1280]) {
  test(`payment screens fit ${width}px and expose all sample states`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/payments?bookingRef=SKY-DEMO-0001');
    await expect(
      page.getByRole('heading', { name: 'Thanh toán', exact: true, level: 1 }),
    ).toBeVisible();
    await page.screenshot({
      path: `test-results/payment-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole('button', { name: 'Hết hạn', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Mô phỏng thanh toán thành công' }),
    ).toBeDisabled();
    await page
      .getByRole('link', { name: 'Xem kết quả mẫu', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Phiên thanh toán mẫu đã hết hạn' }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/payment-result-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  });
}

test('keeps the result across An layout remount when storage is unavailable', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage unavailable');
    };
  });
  await page.goto('/payments?bookingRef=SKY-DEMO-0001');
  await page
    .getByRole('button', { name: 'Mô phỏng thanh toán thành công' })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Xác nhận kết quả mẫu' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Thanh toán mô phỏng thành công' }),
  ).toBeVisible();
});

const PRIMARY = { day: 'rgb(16, 47, 80)', night: 'rgb(244, 199, 107)' };

for (const mode of ['day', 'night'] as const) {
  test(`payment uses An shared ${mode} theme`, async ({ page }) => {
    await page.addInitScript((value) => {
      localStorage.setItem('skycinema.sky-mode', value);
    }, mode);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/payments?bookingRef=SKY-DEMO-0001');
    await expect(page.locator('html')).toHaveAttribute('data-sky', mode);
    await expect(
      page.getByRole('heading', { name: 'Thanh toán', exact: true, level: 1 }),
    ).toBeVisible();
    const submit = page.getByRole('button', {
      name: 'Mô phỏng thanh toán thành công',
    });
    await expect(submit).toHaveCSS('background-color', PRIMARY[mode]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/payment-an-${mode}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  });
}
