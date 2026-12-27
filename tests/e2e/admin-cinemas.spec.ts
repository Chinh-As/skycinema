import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, path: string, role = 'admin') {
  await page.goto(path);
  const loginEmail = page.locator('#login-email');
  if (
    await page
      .waitForSelector('#login-email', { state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false)
  ) {
    await loginEmail.fill(role + '@skycinema.demo');
    await page.locator('#login-password').fill('SkyCinema@2026');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  }
  await expect(page).toHaveURL((url) => url.pathname + url.search === path);
}
test('quản trị rạp và phòng trên giao diện Sky', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const suffix = Date.now();
  await login(page, '/admin/cinemas');
  await expect(
    page.getByRole('heading', { name: 'Rạp', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('Dữ liệu mẫu', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Thêm rạp', exact: true }).click();
  const addCinema = page.getByRole('dialog', { name: 'Thêm rạp' });
  await addCinema
    .getByRole('button', { name: 'Thêm rạp', exact: true })
    .click();
  await expect(addCinema.getByLabel('Mã rạp')).toBeFocused();
  await expect(
    addCinema.getByText('Nhập tên từ 1 đến 120 ký tự.'),
  ).toBeVisible();
  await addCinema.getByLabel('Mã rạp').fill('UI-' + suffix);
  await addCinema.getByLabel('Tên rạp').fill(`Rạp kiểm thử ${suffix}`);
  await addCinema.getByLabel('Địa chỉ').fill('Địa chỉ kiểm thử');
  await addCinema
    .getByRole('button', { name: 'Thêm rạp', exact: true })
    .click();
  await expect(addCinema).toBeHidden();

  await page
    .getByRole('button', { name: `Sửa Rạp kiểm thử ${suffix}` })
    .click();
  const editCinema = page.getByRole('dialog', { name: 'Sửa rạp' });
  await editCinema.getByLabel('Tên rạp').fill(`Rạp đã cập nhật ${suffix}`);
  await editCinema.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await page
    .getByRole('link', { name: `Phòng chiếu Rạp đã cập nhật ${suffix}` })
    .click();
  await expect(
    page.getByRole('heading', {
      name: `Phòng chiếu · Rạp đã cập nhật ${suffix}`,
    }),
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

  await page.getByRole('button', { name: 'Tạo sơ đồ ghế' }).click();
  await page.getByLabel('Số ô mỗi hàng').fill('4');
  await page.getByRole('button', { name: 'Thêm hàng' }).click();
  const setSeat = async (name: string, col: number) => {
    await page.getByRole('button', { name, exact: true }).click();
    await page
      .getByRole('button', { name: new RegExp('Hàng A, ô ' + col + ',') })
      .click();
  };
  await setSeat('VIP', 2);
  await setSeat('Lối đi', 3);
  await setSeat('Đôi', 4);
  await expect(page.getByText('1 hàng · 4 chỗ')).toBeVisible();
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  async function saveLayout() {
    await page.getByRole('button', { name: 'Lưu sơ đồ', exact: true }).click();
    await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(
      page.getByRole('button', { name: 'Chỉnh sửa sơ đồ' }),
    ).toBeVisible();
  }
  await saveLayout();
  await expect(page.getByText('A3-A4')).toBeVisible();
  await page.getByRole('button', { name: 'Chỉnh sửa sơ đồ' }).click();
  await setSeat('Thường', 3);
  await saveLayout();
  await expect(page.getByText('Sức chứa 5 chỗ')).toBeVisible();
  await page.getByRole('button', { name: 'Chỉnh sửa sơ đồ' }).click();
  await page.getByLabel('Sức chứa (chỗ)').fill('7');
  await page.getByRole('button', { name: 'Áp dụng sức chứa' }).click();
  await setSeat('Bảo trì', 1);
  await saveLayout();
  await expect(page.getByText(/Sức chứa 7 chỗ/)).toBeVisible();
  await page.getByRole('link', { name: 'Danh sách phòng' }).click();
  await page.getByRole('link', { name: 'Danh sách rạp' }).click();
  await page
    .getByRole('link', { name: 'Phòng chiếu SkyCinema Nguyễn Trãi' })
    .click();
  await page.getByRole('link', { name: 'Sơ đồ ghế Phòng 01' }).click();
  await expect(page.getByText('Sức chứa 10 chỗ')).toBeVisible();
  await expect(page.getByText(/Sơ đồ đã khóa/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Chỉnh sửa sơ đồ' }),
  ).toHaveCount(0);
  const map = page.getByRole('region', { name: 'Sơ đồ vị trí ghế' });
  await expect(map.getByText('C1-C2')).toBeVisible();
  await expect(map.getByText('Ghế đôi')).toHaveCount(2);

  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(map).toBeVisible();
    expect(await map.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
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
  await expect(drawer.getByRole('group', { name: 'Giao diện' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  await logo.click();
  await expect(page).toHaveURL((url) => url.pathname === '/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'SkyCinema' }),
  ).toBeVisible();
});
test('lập lịch, đặt giá, mở bán và đọc sơ đồ ghế thật', async ({ page }) => {
  await login(page, '/admin/showtimes');
  await page
    .getByLabel('Cụm rạp')
    .selectOption('00000000-0000-4000-8000-000000000401');
  let day = '';
  // Public listings omit drafts left by interrupted runs.
  for (let offset = 30; offset < 60; offset++) {
    const candidate = new Date(Date.now() + offset * 86400000)
      .toISOString()
      .slice(0, 10);
    const listing = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === '/api/v1/admin/showtimes' &&
        url.searchParams.get('date') === candidate
      );
    });
    await page.getByLabel('Ngày chiếu').fill(candidate);
    const feed = await listing;
    expect(feed.ok()).toBe(true);
    if (!(await feed.json()).data.length) {
      day = candidate;
      break;
    }
  }
  expect(day).not.toBe('');
  await page.getByRole('button', { name: 'Tạo suất chiếu' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tìm theo tên').fill('khongcophimnayxyz');
  await expect(dialog.getByText('Không tìm thấy phim phù hợp.')).toBeVisible();
  await dialog.getByLabel('Tìm theo tên').clear();
  await dialog
    .getByLabel('Phim')
    .selectOption('00000000-0000-4000-8000-000000000301');
  await dialog
    .getByLabel('Phòng chiếu')
    .selectOption('00000000-0000-4000-8000-000000000501');
  await dialog.getByLabel('Giờ bắt đầu').fill(day + 'T23:30');
  const nextDay = new Date(Date.parse(day) + 86400000)
    .toISOString()
    .slice(0, 10)
    .split('-')
    .reverse()
    .join('/');
  await expect(
    dialog.getByText('Kết thúc lúc 01:13 ngày ' + nextDay + '.'),
  ).toBeVisible();
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith('/api/v1/admin/showtimes'),
  );
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  const { data: showtime } = await (await created).json();
  await expect(page.getByRole('article')).toContainText('01:13');
  await expect(
    page.getByText('Đã tạo suất nháp', { exact: false }),
  ).toBeVisible();
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 800 });
  for (const control of [
    page.getByRole('button', { name: 'Xóa lọc' }),
    page.getByRole('button', { name: 'Hủy bản nháp' }),
    page.getByRole('article').getByRole('link', { name: /^Sơ đồ ghế / }),
  ]) {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  if (viewport) await page.setViewportSize(viewport);
  await page.getByRole('button', { name: 'Tạo suất chiếu' }).click();
  await dialog.getByLabel('Phim').selectOption(showtime.movieId);
  await dialog.getByLabel('Phòng chiếu').selectOption(showtime.roomId);
  await dialog.getByLabel('Giờ bắt đầu').fill(day + 'T23:45');
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Phòng đã có suất chiếu',
  );
  await dialog
    .getByRole('button', { name: 'Đóng', exact: true })
    .last()
    .click();
  await page.getByRole('button', { name: 'Sửa lịch' }).click();
  await dialog.getByLabel('Giờ bắt đầu').fill(day + 'T19:30');
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('article')).toContainText('21:13');
  await page.getByRole('link', { name: 'Giá vé', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Giá vé', level: 1 }),
  ).toBeVisible();
  await expect(page.getByLabel('Ngày chiếu')).toHaveValue(day);
  await page.getByRole('button', { name: 'Đặt giá' }).click();
  await dialog.getByLabel('Người lớn (VND)').fill('90000');
  await dialog.getByLabel('HSSV-U22 (VND)').fill('80000');
  await dialog.getByLabel('HSSV-U22 đôi (VND)').fill('150000');
  await dialog.getByLabel('Người lớn đôi (VND)').fill('180000');
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('link', { name: 'Suất chiếu', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Suất chiếu', level: 1 }),
  ).toBeVisible();
  await expect(page.getByLabel('Ngày chiếu')).toHaveValue(day);
  await page.getByRole('button', { name: 'Mở bán', exact: true }).click();
  await expect(dialog).toContainText('SkyCinema Nguyễn Trãi');
  await expect(dialog).toContainText('Phòng 01');
  await expect(dialog).toContainText(day.split('-').reverse().join('/'));
  await expect(dialog).toContainText('19:30 – 21:13');
  await dialog.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('article').filter({
      has: page.locator('a[href="/showtimes/' + showtime.id + '/seats"]'),
    }),
  ).toContainText('Đang mở bán');
  await expect(
    page.getByRole('button', { name: 'Bắt đầu chiếu' }),
  ).toBeDisabled();
  await expect(page.getByText(/Có thể bắt đầu lúc 19:30/)).toBeVisible();
  const response = await page.request.get('/api/v1/showtimes?date=' + day);
  expect(response.ok()).toBe(true);
  const { data } = await response.json();
  expect(data).toEqual([
    expect.objectContaining({ id: showtime.id, minPriceVnd: 80000 }),
  ]);
  const seats = await page.request.get(
    '/api/v1/showtimes/' + data[0].id + '/seats',
  );
  expect(seats.status()).toBe(200);
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.goto('/showtimes?date=' + day);
  const link = page
    .locator('a[href="/showtimes/' + data[0].id + '/seats"]')
    .first();
  await expect(link).toContainText('19:30');
  await link.click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Chọn ghế' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: /Ghế A1,/ }).click();
  await page.getByLabel('Loại vé A1').selectOption('student');
  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 800 });
    const proceed = page.getByRole('button', { name: 'Tiếp tục', exact: true });
    await expect(proceed).toBeEnabled();
    // A trial click also verifies that the floating assistant does not intercept taps.
    await proceed.click({ trial: true, timeout: 5000 });
  }
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.getByRole('button', { name: 'Giữ ghế & Tiếp tục' }).click();
  await page
    .getByRole('button', { name: 'Tiếp tục Combo & thông tin' })
    .click();
  await expect(
    page.getByRole('button', { name: 'Tăng số lượng Combo một người' }),
  ).toBeVisible();
  await expect(page.getByText('Combo Sky Solo')).toHaveCount(0);
  // Simulate opening the checkout URL without the router's hold handoff.
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(page.url());
  await page
    .getByRole('button', { name: 'Tăng số lượng Combo một người' })
    .click();
  await page.getByLabel(/Họ và tên/i).fill('Khách kiểm thử');
  const recipientEmail = page.getByLabel(/Email/i);
  await expect(recipientEmail).toHaveValue('admin@skycinema.demo');
  await expect(recipientEmail).not.toBeEditable();
  await page.getByLabel(/Số điện thoại/i).fill('0901234567');
  const order = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' && r.url().endsWith('/api/v1/bookings'),
  );
  await page.getByRole('button', { name: /Thanh toán/i }).click();
  const result = await order;
  expect(result.status()).toBe(201);
  expect((await result.json()).data).toMatchObject({
    seatsSubtotalVnd: 80000,
    seats: [expect.objectContaining({ isStudent: true, unitPriceVnd: 80000 })],
    combosSubtotalVnd: 65000,
    totalVnd: 145000,
    combos: [
      {
        comboId: '00000000-0000-4000-8000-000000000801',
        quantity: 1,
        unitPriceVnd: 65000,
      },
    ],
  });
});
test('tạo combo và ngừng bán trên màn hình quản trị', async ({ page }) => {
  await login(page, '/admin/combos');
  await page
    .getByLabel('Cụm rạp')
    .selectOption('00000000-0000-4000-8000-000000000401');
  await page.getByRole('button', { name: 'Thêm combo' }).click();
  const dialog = page.getByRole('dialog');
  const code = 'TEST-' + Date.now();
  await dialog.getByLabel('Mã combo').fill(code);
  await dialog.getByLabel('Tên combo').fill('Combo thử');
  await dialog.getByLabel('Giá (VND)').fill('60000');
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  const row = page.getByRole('article').filter({ hasText: code });
  await row.getByRole('button', { name: 'Sửa combo' }).click();
  await dialog.getByLabel('Đang bán').uncheck();
  await dialog.getByRole('button', { name: 'Lưu' }).click();
  await expect(row.getByText('Ngừng bán')).toBeVisible();
});
test('giữ đúng rạp khi xem giá, combo và chọn ghế theo phòng', async ({
  page,
}) => {
  const cinemaId = '00000000-0000-4000-8000-000000000402';
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(Date.now() + 86400000);
  await login(page, '/admin/cinemas/' + cinemaId + '/rooms');
  await page.getByRole('link', { name: 'Lịch chiếu của rạp' }).click();
  await expect(page.getByLabel('Cụm rạp')).toHaveValue(cinemaId);
  await page.getByLabel('Ngày chiếu').fill(day);
  await page.getByLabel('Trạng thái').selectOption('on_sale');
  await page.getByRole('link', { name: 'Combo', exact: true }).click();
  await expect(page.getByLabel('Cụm rạp')).toHaveValue(cinemaId);
  await expect(
    page.getByRole('article').filter({ hasText: 'SOLO' }),
  ).toContainText('60.000');
  await page.getByRole('link', { name: 'Giá vé', exact: true }).click();
  await expect(page.getByLabel('Ngày chiếu')).toHaveValue(day);
  await expect(page.getByLabel('Trạng thái')).toHaveValue('on_sale');
  const evening = page
    .getByRole('article')
    .filter({ hasText: 'Phòng 02' })
    .filter({ hasText: '19:30' });
  await expect(evening).toContainText(/(80|95|110)\.000/);
  await expect(
    evening.getByRole('link', { name: 'Sơ đồ ghế Phòng 02' }),
  ).toHaveAttribute(
    'href',
    '/admin/rooms/00000000-0000-4000-8000-000000000503/seats?cinemaId=' +
      cinemaId,
  );
  await page.getByRole('link', { name: 'Suất chiếu', exact: true }).click();
  const scheduleUrl = page.url();
  await evening.getByRole('link', { name: 'Sơ đồ ghế Phòng 02' }).click();
  await page.getByRole('link', { name: 'Quay lại suất chiếu' }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.href.split('#')[0] === scheduleUrl && url.hash.startsWith('#show-'),
  );
  await expect(evening).toBeVisible();
  const seats = await evening
    .getByRole('link', { name: 'Xem ghế' })
    .getAttribute('href');
  await page.goto(
    '/showtimes?date=' + day + '&cinema=' + cinemaId + '&slot=evening',
  );
  const publicLink = page.locator('a[href="' + seats + '"]').first();
  await expect(publicLink).toContainText('19:30');
  await publicLink.click();
  await expect(page.getByRole('button', { name: /Ghế A1,/ })).toBeVisible();
});

test('manager chỉ xem rạp được gán', async ({ page }) => {
  await login(page, '/admin/cinemas', 'manager');
  await expect(
    page.getByRole('heading', { name: 'Rạp', level: 1 }),
  ).toBeVisible();
  const header = page.getByRole('banner');
  await expect(header.getByText('Quản lý Rạp Mẫu 01')).toBeVisible();
  await expect(header.getByText('Quản lý rạp', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Combo', exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Phòng chiếu SkyCinema Nguyễn Trãi' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thêm rạp' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Suất chiếu', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Tạo suất chiếu' }),
  ).toBeEnabled();
  await expect(page.getByLabel('Cụm rạp').locator('option')).toHaveCount(1);
  await login(
    page,
    '/admin/showtimes?cinemaId=00000000-0000-4000-8000-000000000402',
    'manager',
  );
  await expect(
    page.getByText('Rạp không tồn tại hoặc ngoài phạm vi quản lý'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Tạo suất chiếu' }),
  ).toBeDisabled();
  await page
    .getByLabel('Cụm rạp')
    .selectOption('00000000-0000-4000-8000-000000000401');
  await expect(
    page.getByRole('button', { name: 'Tạo suất chiếu' }),
  ).toBeEnabled();
  await login(page, '/admin/combos', 'manager');
  await expect(
    page.getByText('Bạn không có quyền truy cập trang này'),
  ).toBeVisible();
});
