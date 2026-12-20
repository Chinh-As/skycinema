import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { scheduleListSchema } from '@skycinema/contracts';

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
] as const;

async function assertNoSeriousA11yViolations(
  page: import('@playwright/test').Page,
  label: string,
) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  expect(
    severe,
    `${label} serious/critical WCAG 2.1 AA violations: ${JSON.stringify(
      severe.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.length,
      })),
    )}`,
  ).toEqual([]);
}

test('critical journeys pass WCAG 2.1 AA across 360px, 768px, and 1280px viewports', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const res = await page.request.get('/api/v1/showtimes?page=1&pageSize=20');
  expect(res.status()).toBe(200);
  const firstShowtime = scheduleListSchema
    .parse(await res.json())
    .data.find((s) => !s.onlineBookingClosed);
  expect(firstShowtime).toBeDefined();

  // Sign in as admin so admin dashboard check runs authenticated
  await page.goto('/login');
  await page.locator('#login-email').fill('admin@skycinema.demo');
  await page.locator('#login-password').fill('SkyCinema@2026');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);

  const routes = [
    { path: '/', label: 'home' },
    { path: `/movies/${firstShowtime!.movieId}`, label: 'movie-detail' },
    { path: `/showtimes/${firstShowtime!.id}/seats`, label: 'seat-map' },
    { path: '/checkout/demo-booking-02', label: 'checkout' },
    { path: '/admin', label: 'admin-dashboard' },
  ];

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    for (const route of routes) {
      await page.goto(route.path, { waitUntil: 'load' });
      await page.locator('h1').first().waitFor({ state: 'visible' });
      await assertNoSeriousA11yViolations(
        page,
        `${route.label}@${viewport.width}px`,
      );
    }
  }
});
