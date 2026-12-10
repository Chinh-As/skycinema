import { test, expect } from '@playwright/test';

test('shared UI loads and Core connects', async ({ page, request }) => {
  const health = await request.get('/api/v1/health');
  expect(health.ok()).toBeTruthy();

  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'SkyCinema' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Phim nổi bật' }),
  ).toBeVisible();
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

  await page.getByRole('button', { name: 'Mở menu' }).click();
  await page
    .getByRole('dialog', { name: 'Menu' })
    .getByRole('link', { name: 'Đăng nhập', exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Đăng nhập' }),
  ).toBeVisible();
});
