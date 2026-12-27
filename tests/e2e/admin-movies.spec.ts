import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, path: string) {
  await page.goto(`/login?redirect=${encodeURIComponent(path)}`);
  await page.locator('#login-email').fill('admin@skycinema.demo');
  await page.locator('#login-password').fill('SkyCinema@2026');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === path);
}

async function createGenre(page: Page, name: string) {
  await page.getByRole('button', { name: 'Thêm thể loại' }).click();
  const dialog = page.getByRole('dialog', { name: 'Thêm thể loại' });
  await dialog.getByLabel('Tên thể loại').fill(name);
  await dialog.getByRole('button', { name: 'Thêm thể loại' }).click();
  await expect(dialog).toBeHidden();
}

async function deleteGenre(page: Page, name: string) {
  await page.getByRole('button', { name: `Xóa ${name}` }).click();
  await page
    .getByRole('dialog', { name: 'Xóa thể loại?' })
    .getByRole('button', { name: 'Xóa thể loại' })
    .click();
  await expect(page.getByRole('cell', { name, exact: true })).toHaveCount(0);
}

test.describe('quản trị phim và thể loại', () => {
  test('thêm, sửa nhanh, ngừng và xóa phim; khách chỉ thấy phim đang hoạt động', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const suffix = Date.now();
    const genre = `Thể loại E2E ${suffix}`;
    const title = `Phim E2E ${suffix}`;

    await login(page, '/admin/genres');
    await createGenre(page, genre);

    await page.goto('/admin/movies');
    await page.getByRole('button', { name: 'Thêm phim' }).click();
    const form = page.getByRole('dialog', { name: 'Thêm phim' });
    await form.getByLabel('Tên phim').fill(title);

    await form.getByRole('button', { name: 'Hủy' }).click();
    const unsaved = page.getByRole('dialog', { name: 'Bỏ thay đổi chưa lưu?' });
    await unsaved.getByRole('button', { name: 'Tiếp tục sửa' }).click();
    await expect(form.getByLabel('Tên phim')).toHaveValue(title);

    await form.getByRole('button', { name: 'Thêm phim' }).click();
    await expect(form.getByLabel('Mô tả')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await form.getByLabel('Mô tả').fill('Phim do bài kiểm tra tạo.');
    await form.getByLabel('Thời lượng (phút)').fill('100');
    await form.getByLabel('Ngày khởi chiếu').fill('2026-12-01');
    await form.getByLabel('Nhãn tuổi').selectOption('P');
    await form.getByLabel('Trạng thái').selectOption('active');
    await form
      .getByLabel('Thể loại (chọn nhiều)')
      .selectOption({ label: genre });
    await form.getByLabel('Đạo diễn').fill(`Daodien${suffix}`);
    await form.getByRole('button', { name: 'Thêm phim' }).click();
    await expect(form).toBeHidden();

    const search = page.getByLabel('Tìm kiếm');
    await search.fill(title);
    const row = page.getByRole('row').filter({ hasText: title });
    await expect(row.getByText('Thiếu poster')).toBeVisible();
    await expect(row.getByText('Thiếu trailer')).toBeVisible();
    await expect(row.getByText('Chưa có suất')).toBeVisible();
    await row.getByLabel(`Nhãn tuổi của ${title}`).selectOption('T13');
    await expect(page.getByText('Đã đổi nhãn tuổi thành T13')).toBeVisible();

    const guest = await page.context().browser()!.newContext();
    try {
      const customer = await guest.newPage();
      await customer.goto(new URL('/movies', page.url()).href);
      await customer.getByLabel('Tìm phim').fill(`Daodien${suffix}`);
      await customer
        .getByRole('option', { name: new RegExp(`${title}.*Đạo diễn`) })
        .click();
      await expect(
        customer.getByRole('heading', { name: title, level: 1 }),
      ).toBeVisible();
      await expect(customer.getByText('T13').first()).toBeVisible();

      await row.getByRole('button', { name: /^Ngừng/ }).click();
      const deactivate = page.getByRole('dialog', {
        name: 'Ngừng hoạt động phim?',
      });
      await expect(
        deactivate.getByText('Phim không có suất sắp chiếu nào đang mở bán.'),
      ).toBeVisible();
      await deactivate.getByRole('button', { name: 'Ngừng hoạt động' }).click();
      await expect(deactivate).toBeHidden();
      await customer.reload();
      await expect(
        customer.getByRole('heading', { name: title, level: 1 }),
      ).toHaveCount(0);
    } finally {
      await guest.close();
    }

    await page.goto('/admin/genres');
    await page.getByRole('button', { name: `Xóa ${genre}` }).click();
    await page
      .getByRole('dialog', { name: 'Không xóa được thể loại' })
      .getByRole('link', { name: 'Xem các phim này' })
      .click();
    await expect(page).toHaveURL(/\/admin\/movies\?genre=/);
    await row.getByRole('button', { name: /^Sửa/ }).click();
    const edit = page.getByRole('dialog', { name: 'Sửa phim' });
    await edit.getByRole('button', { name: 'Xóa', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Xóa phim?' })
      .getByRole('button', { name: 'Xóa phim' })
      .click();
    await expect(page.getByText('Không có phim phù hợp')).toBeVisible();

    await page.goto('/admin/genres');
    await deleteGenre(page, genre);
  });

  test('phim đã có suất thì cảnh báo và không xóa được', async ({ page }) => {
    await login(page, '/admin/movies');
    const booked = page
      .getByRole('row')
      .filter({ hasText: /\d+ suất/ })
      .first();
    await booked.getByRole('button', { name: /^Ngừng/ }).click();
    const deactivate = page.getByRole('dialog', {
      name: 'Ngừng hoạt động phim?',
    });
    await expect(deactivate.getByRole('status')).toContainText(/\d+ suất/);
    await deactivate.getByRole('button', { name: 'Hủy' }).click();

    await booked.getByRole('button', { name: /^Sửa/ }).click();
    await page
      .getByRole('dialog', { name: 'Sửa phim' })
      .getByRole('button', { name: 'Xóa', exact: true })
      .click();
    await page
      .getByRole('dialog', { name: 'Xóa phim?' })
      .getByRole('button', { name: 'Xóa phim' })
      .click();
    await expect(
      page
        .getByRole('dialog', { name: 'Không xóa được phim' })
        .getByText(/đã có \d+ suất chiếu/),
    ).toBeVisible();
  });

  test('thêm, chặn trùng, đổi tên, lọc và xóa thể loại', async ({ page }) => {
    const suffix = Date.now();
    const name = `Thể loại trống ${suffix}`;
    const renamed = `Thể loại mới ${suffix}`;
    await login(page, '/admin/genres');
    await createGenre(page, name);

    await page.getByRole('button', { name: 'Thêm thể loại' }).click();
    const dialog = page.getByRole('dialog', { name: 'Thêm thể loại' });
    await dialog.getByLabel('Tên thể loại').fill(name);
    await dialog.getByRole('button', { name: 'Thêm thể loại' }).click();
    await expect(dialog.getByLabel('Tên thể loại')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await dialog.getByRole('button', { name: 'Hủy' }).click();

    await page.getByRole('button', { name: `Sửa ${name}` }).click();
    await page.getByRole('row').getByLabel('Tên thể loại').fill(renamed);
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    const cell = page.getByRole('cell', { name: renamed, exact: true });
    await expect(cell).toBeVisible();

    const usage = page.getByLabel('Số phim');
    await usage.selectOption({ label: 'Đã có phim' });
    await expect(cell).toHaveCount(0);
    await usage.selectOption({ label: 'Chưa có phim' });
    await expect(cell).toBeVisible();
    await deleteGenre(page, renamed);
  });
});
