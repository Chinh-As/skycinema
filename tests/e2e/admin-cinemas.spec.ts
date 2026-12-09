import { expect, test } from '@playwright/test';

test('quản trị rạp và phòng trên giao diện Sky', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/admin/cinemas');
  await expect(
    page.getByRole('heading', { name: 'Rạp', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('Dữ liệu mẫu', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Thêm rạp', exact: true }).click();
  const addCinema = page.getByRole('dialog', { name: 'Thêm rạp' });
  await addCinema
    .getByRole('button', { name: 'Thêm rạp', exact: true })
    .click();
  await expect(addCinema.getByLabel('Mã rạp')).toBeFocused();
  await expect(
    addCinema.getByText('Nhập tên từ 1 đến 120 ký tự.'),
  ).toBeVisible();
  await addCinema.getByLabel('Mã rạp').fill('UI-TEST');
  await addCinema.getByLabel('Tên rạp').fill('Rạp kiểm thử');
  await addCinema.getByLabel('Địa chỉ').fill('Địa chỉ kiểm thử');
  await addCinema
    .getByRole('button', { name: 'Thêm rạp', exact: true })
    .click();
  await expect(addCinema).toBeHidden();

  await page.getByRole('button', { name: 'Sửa Rạp kiểm thử' }).click();
  const editCinema = page.getByRole('dialog', { name: 'Sửa rạp' });
  await editCinema.getByLabel('Tên rạp').fill('Rạp đã cập nhật');
  await editCinema.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await page.getByRole('link', { name: 'Phòng chiếu Rạp đã cập nhật' }).click();
  await expect(
    page.getByRole('heading', { name: 'Phòng chiếu · Rạp đã cập nhật' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Thêm phòng', exact: true }).click();
  const addRoom = page.getByRole('dialog', { name: 'Thêm phòng' });
  await addRoom.getByLabel('Mã phòng').fill('ROOM-02');
  await addRoom.getByLabel('Tên phòng').fill('Phòng kiểm thử');
  await addRoom
    .getByRole('button', { name: 'Thêm phòng', exact: true })
    .click();
  await page.getByRole('link', { name: 'Sơ đồ ghế Phòng kiểm thử' }).click();
  await expect(
    page.getByRole('heading', { name: 'Phòng chưa có ghế' }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Danh sách phòng' }).click();
  await page.getByRole('link', { name: 'Danh sách rạp' }).click();
  await page
    .getByRole('link', { name: 'Phòng chiếu SkyCinema Nguyễn Trãi' })
    .click();
  await page.getByRole('link', { name: 'Sơ đồ ghế Phòng 01' }).click();
  await expect(page.getByText('Sức chứa 10 chỗ')).toBeVisible();
  const map = page.getByRole('region', { name: 'Sơ đồ vị trí ghế' });
  await expect(map.getByText('C1-C2')).toBeVisible();
  await expect(map.getByText('Ghế đôi')).toHaveCount(2);

  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(map).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }

  await page.setViewportSize({ width: 360, height: 800 });
  const header = page.getByRole('banner');
  const logo = header.getByRole('link', { name: 'SkyCinema, về trang khách' });
  await expect(logo).toBeVisible();
  const menu = header.getByRole('button', { name: 'Mở menu quản trị' });
  await menu.click();
  const drawer = page.getByRole('dialog', { name: 'Menu quản trị' });
  await expect(
    drawer.getByRole('link', { name: 'Rạp', exact: true }),
  ).toBeVisible();
  await expect(
    drawer.getByRole('group', { name: 'Chế độ trời' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  await logo.click();
  await expect(page).toHaveURL((url) => url.pathname === '/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'SkyCinema' }),
  ).toBeVisible();
});
