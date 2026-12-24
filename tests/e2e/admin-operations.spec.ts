import { expect, test } from '@playwright/test';

test('khách chưa đăng nhập bị chuyển hướng; customer nhận 403; admin quản lý users, dashboard và reports không còn placeholder', async ({
  page,
}) => {
  // 1. Guest redirected to login
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login\?redirect=/);

  // 2. Customer gets 403 view
  await page.locator('#login-email').fill('customer@skycinema.demo');
  await page.locator('#login-password').fill('SkyCinema@2026');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  await page.goto('/admin');
  await expect(page.getByText('403', { exact: false })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Tổng quan quản trị', level: 1 }),
  ).toHaveCount(0);

  // 3. Sign out and log in as admin
  await page.context().clearCookies();
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto('/login?redirect=/admin');
  await page.locator('#login-email').fill('admin@skycinema.demo');
  await page.locator('#login-password').fill('SkyCinema@2026');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(
    page.getByRole('heading', { name: 'Tổng quan quản trị', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('đang phát triển', { exact: false })).toHaveCount(
    0,
  );

  // 4. Admin Users management
  await page.goto('/admin/users');
  await expect(
    page.getByRole('heading', { name: 'Người dùng', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('customer@skycinema.demo')).toBeVisible();

  // 5. Admin Reports rendering without placeholder
  await page.goto('/admin/reports');
  await expect(
    page.getByRole('heading', { name: 'Báo cáo doanh thu', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('đang phát triển', { exact: false })).toHaveCount(
    0,
  );
});
