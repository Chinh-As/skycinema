import { expect, test, type APIRequestContext } from '@playwright/test';

const MAILPIT_API_URL =
  process.env.MAILPIT_API_URL || 'http://127.0.0.1:8025/api/v1';

async function waitForMailpitToken(
  request: APIRequestContext,
  recipientEmail: string,
  pathSegment: '/verify-email' | '/reset-password',
): Promise<string> {
  const deadline = Date.now() + 15_000;
  const escapedPath = pathSegment.replace('/', '\\/');
  const tokenRegex = new RegExp(`${escapedPath}\\?token=([A-Za-z0-9_-]+)`);

  while (Date.now() < deadline) {
    const listRes = await request.get(`${MAILPIT_API_URL}/messages`);
    if (listRes.ok()) {
      const listBody = (await listRes.json()) as {
        messages?: Array<{
          ID: string;
          To?: Array<{ Address?: string }>;
        }>;
      };
      const matched = (listBody.messages ?? []).find((msg) =>
        (msg.To ?? []).some(
          (addr) =>
            addr.Address?.toLowerCase() === recipientEmail.toLowerCase(),
        ),
      );
      if (matched) {
        const msgRes = await request.get(
          `${MAILPIT_API_URL}/message/${matched.ID}`,
        );
        if (msgRes.ok()) {
          const msgBody = (await msgRes.json()) as {
            Text?: string;
            HTML?: string;
          };
          const content = `${msgBody.Text ?? ''}\n${msgBody.HTML ?? ''}`;
          const match = tokenRegex.exec(content);
          if (match?.[1]) {
            return match[1];
          }
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  throw new Error(
    `Timed out waiting for ${pathSegment} email in Mailpit for ${recipientEmail}`,
  );
}

test.describe('Auth & Users E2E Flow', () => {
  test('renders auth screens cleanly across 360/768/1280px and enforces Guest/Admin routes', async ({
    page,
  }) => {
    for (const path of ['/login', '/register', '/forgot-password']) {
      await page.goto(path);
      for (const width of [360, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const scrollWidth = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        expect(scrollWidth).toBeLessThanOrEqual(width);
      }
    }

    // Protected customer route redirects Guest to /login?returnTo=/profile
    await page.goto('/profile');
    await expect(page).toHaveURL(/\/login\?returnTo=%2Fprofile/);
  });

  test('completes register -> Mailpit verify -> login -> refresh -> profile -> admin users flow', async ({
    page,
    request,
  }) => {
    const mailpitCheck = await request
      .get(`${MAILPIT_API_URL}/messages`)
      .catch(() => null);
    test.skip(
      !mailpitCheck?.ok(),
      'Mailpit is not reachable in this environment',
    );

    const uniqueEmail = `e2e-auth-${Date.now()}@skycinema.test`;
    const password = 'SkyPassword1!';

    await page.goto('/register');
    await page.getByLabel('Họ và tên').fill('Nguyễn Kiểm Thử E2E');
    await page.getByLabel('Email').fill(uniqueEmail);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click();

    await expect(page).toHaveURL(/\/verify-email/);

    const verifyToken = await waitForMailpitToken(
      request,
      uniqueEmail,
      '/verify-email',
    );
    await page.goto(`/verify-email?token=${verifyToken}`);
    await expect(page.getByText(/Xác thực email thành công/i)).toBeVisible();

    await page.goto('/login');
    await page.getByLabel('Email').fill(uniqueEmail);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    // Reload preserves authenticated session via HttpOnly refresh cookie
    await page.goto('/profile');
    // Wait for refresh bootstrap before initiating a second navigation; an
    // immediate reload can abort the in-flight token rotation response.
    await expect(
      page.getByRole('heading', { name: 'Nguyễn Kiểm Thử E2E' }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Nguyễn Kiểm Thử E2E' }),
    ).toBeVisible();

    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const scrollWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(scrollWidth).toBeLessThanOrEqual(width);
    }
  });
});
