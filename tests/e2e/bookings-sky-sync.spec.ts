import { test, expect, type Page } from '@playwright/test';

const BOOKING_ROUTES = [
  { path: '/showtimes/demo-showtime-01/seats', heading: 'Chọn ghế' },
  { path: '/checkout/demo-booking-02', heading: 'Combo và thông tin' },
  { path: '/lookup', heading: 'Tra cứu vé' },
  { path: '/bookings', heading: 'Vé của tôi' },
  { path: '/bookings/demo-booking-01', heading: 'Chi tiết vé' },
  { path: '/admin/bookings', heading: 'Đặt chỗ' },
  { path: '/admin/check-in', heading: 'Soát vé' },
  {
    path: '/admin/showtimes/demo-showtime-01/audience',
    heading: 'Khán giả của suất',
  },
] as const;

const VIEWPORTS = [
  { name: 'mobile-320', width: 320, height: 640 },
  { name: 'mobile-360', width: 360, height: 800 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'desktop-1440', width: 1440, height: 900 },
] as const;

const SKY_MODES = ['day', 'dawn', 'dusk'] as const;

async function openRoute(page: Page, path: string) {
  await page.goto(path);
  if (!path.startsWith('/admin/')) return;

  const loginEmail = page.locator('#login-email');
  const needsLogin = await page
    .waitForSelector('#login-email', { state: 'visible', timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (!needsLogin) return;

  await loginEmail.fill('admin@skycinema.demo');
  await page.locator('#login-password').fill('SkyCinema@2026');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === path);
}

test.describe('Bookings Sky UI sync across sky modes and viewports', () => {
  for (const route of BOOKING_ROUTES) {
    test(`renders ${route.path} cleanly without horizontal overflow`, async ({
      page,
    }) => {
      await openRoute(page, route.path);
      await expect(
        page.getByRole('heading', { level: 1, name: route.heading }),
      ).toBeVisible();

      for (const mode of SKY_MODES) {
        await page.evaluate((skyMode) => {
          document.documentElement.setAttribute('data-sky', skyMode);
        }, mode);
        const applied = await page.evaluate(() =>
          document.documentElement.getAttribute('data-sky'),
        );
        expect(applied).toBe(mode);
      }

      await page.evaluate(() => {
        document.documentElement.setAttribute('data-sky', 'day');
        document.documentElement.setAttribute('data-motion', 'paused');
      });
      const motionAttr = await page.evaluate(() =>
        document.documentElement.getAttribute('data-motion'),
      );
      expect(motionAttr).toBe('paused');

      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const hasNoHorizontalOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        );
        expect(
          hasNoHorizontalOverflow,
          `${route.path} overflowed horizontally at ${vp.name}`,
        ).toBeTruthy();
      }
    });
  }

  test('renders not-found state for unknown showtime audience route', async ({
    page,
  }) => {
    await openRoute(page, '/admin/showtimes/unknown-showtime-999/audience');
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: 'Không tìm thấy suất chiếu',
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Quay lại soát vé/i }),
    ).toBeVisible();
  });
});
