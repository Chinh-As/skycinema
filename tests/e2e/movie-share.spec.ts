import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { scheduleListSchema } from '../../packages/contracts/src/scheduling';

let movieId = '';

test.beforeAll(async ({ request }) => {
  const response = await request.get('/api/v1/showtimes?pageSize=100');
  const show = scheduleListSchema
    .parse(await response.json())
    .data.find((row) => !row.onlineBookingClosed);
  if (!show) throw new Error('Không có suất nào còn bán online');
  movieId = show.movieId;
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the page is readable and has Open Graph tags', async ({ page }) => {
    const response = await page.goto(`/share/movies/${movieId}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('a[href$="/seats"]').first()).toBeVisible();
    await expect(page.getByRole('switch')).toBeHidden();
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      'content',
      new RegExp(`/share/movies/${movieId}$`),
    );
  });
});

test('shares the day or night choice with the web app', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) {
      errors.push(message.text());
    }
  });
  await page.goto(`/share/movies/${movieId}`);
  await page.getByRole('switch', { name: 'Ban đêm' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-sky', 'night');
  expect(errors).toEqual([]);

  await page.locator('a[href$="/seats"]').first().click();
  await expect(page).toHaveURL(/\/showtimes\/[\w-]+\/seats/);
  await expect(page.locator('html')).toHaveAttribute('data-sky', 'night');

  await page.evaluate(() => localStorage.setItem('skycinema.sky-mode', 'day'));
  await page.goBack();
  await expect(page).toHaveURL(/\/share\/movies\//);
  await expect(page.locator('html')).toHaveAttribute('data-sky', 'day');
});

test('shows one day at a time', async ({ page }) => {
  await page.goto(`/share/movies/${movieId}`);
  const days = page.getByRole('group', { name: 'Chọn ngày chiếu' });
  const last = days.getByRole('radio').last();
  await last.check();
  await expect(last).toBeChecked();
  await expect(page.locator('.day:visible')).toHaveCount(1);
  await expect(page.locator('.day').last()).toBeVisible();
});

test('leads back to the web app from the header', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/share/movies/${movieId}`);
  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: 'Đăng ký' })).toBeVisible();
  await header.getByRole('link', { name: 'Lịch chiếu' }).click();
  await expect(page).toHaveURL(/\/showtimes/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/share/movies/${movieId}`);
  const login = page.getByRole('link', { name: 'Đăng nhập' });
  await expect(login).toBeHidden();
  await page.locator('.menu summary').click();
  await expect(page.getByRole('switch', { name: 'Ban đêm' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(login).toBeHidden();
  await page.locator('.menu summary').click();
  await login.click();
  await expect(page).toHaveURL(/\/login/);
});

test('copies the share link from the movie page', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(`/movies/${movieId}`);
  await page.getByRole('button', { name: 'Chia sẻ' }).click();
  await expect(page.getByText('Đã chép link')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL(`/share/movies/${movieId}`, page.url()).href,
  );
});

test('has no accessibility errors or sideways scrolling', async ({ page }) => {
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const mode of ['day', 'night']) {
      await page.goto(`/share/movies/${movieId}`);
      await page.evaluate(
        (value) => localStorage.setItem('skycinema.sky-mode', value),
        mode,
      );
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-sky', mode);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(violations.map((item) => item.id)).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
    }
  }
});

test('shows an HTML page for an unknown movie', async ({ page }) => {
  const response = await page.goto('/share/movies/khong-co');
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { name: 'Không tìm thấy phim' }),
  ).toBeVisible();
});
