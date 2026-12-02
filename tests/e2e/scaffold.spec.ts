import { test, expect } from '@playwright/test';
test('scaffold loads and Core connects', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Cùng xây dựng trải nghiệm điện ảnh.' }),
  ).toBeVisible();
  await expect(page.getByRole('status')).toContainText(
    'Core API đang hoạt động',
  );
  await expect(
    page.getByRole('link', { name: 'Mô-đun phim', exact: true }),
  ).toHaveCSS('color', 'rgb(255, 255, 255)');
  await page.screenshot({
    path: 'test-results/skycinema-desktop.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: 'test-results/skycinema-mobile.png',
    fullPage: true,
  });
  await page
    .getByRole('link', { name: 'Tài khoản', exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole('heading', { name: 'Trang đang chờ triển khai' }),
  ).toBeVisible();
});
