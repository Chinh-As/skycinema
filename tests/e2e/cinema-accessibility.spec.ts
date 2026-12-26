import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const cinema = '00000000-0000-4000-8000-000000000401';
const room = '00000000-0000-4000-8000-000000000501';
const screens = [
  ['cinemas', 'a[href="/admin/cinemas/' + cinema + '/rooms"]'],
  [
    'cinemas/' + cinema + '/rooms',
    'a[href*="/admin/rooms/' + room + '/seats"]',
  ],
  [
    'rooms/' + room + '/seats?cinemaId=' + cinema,
    '[aria-label="Bố trí ghế vật lý"]',
  ],
  ['showtimes?cinemaId=' + cinema, 'article'],
  ['pricing?cinemaId=' + cinema, '#default-title'],
  ['combos?cinemaId=' + cinema, 'article'],
] as const;
test('cinema management adapts at 360, 768 and 1280px and passes automated WCAG checks', async ({
  page,
}, info) => {
  test.setTimeout(150000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/login');
  await page.locator('#login-email').fill('admin@skycinema.demo');
  await page.locator('#login-password').fill('SkyCinema@2026');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  for (const [path, selector] of screens) {
    await page.goto('/admin/' + path);
    await expect(page.locator(selector + ':visible').first()).toBeVisible({
      timeout: 12000,
    });
    if (path.startsWith('pricing')) {
      const button = page.getByRole('button', {
        name: 'Thiết lập giá mặc định',
      });
      await button.focus();
      await page.keyboard.press('Enter');
      for (const label of [
        'Người lớn',
        'Người lớn đôi',
        'HSSV-U22',
        'HSSV-U22 đôi',
      ]) {
        await expect(
          page.getByRole('spinbutton', { name: label + ' (VND)', exact: true }),
        ).toBeVisible();
      }
    }
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: width === 768 ? 1024 : 800 });
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const label = path.split('?')[0].split('/').at(-1) + '-' + width;
      if (process.env.CINEMA_SCREENSHOTS === '1')
        await page.screenshot({
          path: info.outputPath(label + '.png'),
          animations: 'disabled',
        });
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth),
          path + ' ' + width,
        )
        .toBeLessThanOrEqual(width);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const problems = violations
        .filter((v) => v.impact === 'critical' || v.impact === 'serious')
        .map((v) => ({
          id: v.id,
          element: v.nodes[0].target,
          reason: v.nodes[0].failureSummary,
        }));
      expect.soft(problems, label).toEqual([]);
    }
  }
});
