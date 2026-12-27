import { expect, test, type Page } from '@playwright/test';
import {
  scheduleListSchema,
  type ScheduleItem,
} from '../../packages/contracts/src/scheduling';
import {
  movieListResponseSchema,
  TIME_SLOT_HOURS,
} from '../../packages/contracts/src/movies';

const DAY_MS = 24 * 60 * 60_000;
const [EVENING_FROM, EVENING_TO] = TIME_SLOT_HOURS.evening;

const vietnamDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
});
const vietnamTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const tomorrow = vietnamDate.format(Date.now() + DAY_MS);
const [, month, day] = tomorrow.split('-');

const startTime = (row: ScheduleItem) =>
  vietnamTime.format(new Date(row.startsAtIso));

function isEvening(row: ScheduleItem) {
  const hour = Number(startTime(row).slice(0, 2));
  return hour >= EVENING_FROM && hour < EVENING_TO;
}

async function getJson(page: Page, path: string) {
  const response = await page.request.get(path);
  expect(response.ok()).toBe(true);
  return response.json();
}

async function loadTomorrow(page: Page) {
  const { data: movies } = movieListResponseSchema.parse(
    await getJson(page, '/api/v1/movies?releaseState=now-showing&pageSize=100'),
  );
  const { data: schedule, pagination } = scheduleListSchema.parse(
    await getJson(page, `/api/v1/showtimes?date=${tomorrow}&pageSize=100`),
  );
  expect(pagination.total).toBe(schedule.length);
  expect(
    schedule.every(
      (row) => vietnamDate.format(new Date(row.startsAtIso)) === tomorrow,
    ),
  ).toBe(true);

  const nowShowingIds = new Set(movies.map((movie) => movie.id));
  const nowShowing = schedule.filter((row) => nowShowingIds.has(row.movieId));
  const target = nowShowing.filter(isEvening).at(-1);
  if (!target) throw new Error(`Không có suất buổi tối ngày ${tomorrow}`);
  return { schedule, nowShowing, target };
}

const filtersFor = (target: ScheduleItem) => [
  {
    label: 'Rạp',
    param: 'cinema',
    value: target.cinemaId,
    matches: (row: ScheduleItem) => row.cinemaId === target.cinemaId,
  },
  {
    label: 'Định dạng',
    param: 'format',
    value: target.format,
    matches: (row: ScheduleItem) => row.format === target.format,
  },
  {
    label: 'Khung giờ',
    param: 'slot',
    value: 'evening',
    matches: isEvening,
  },
];

async function chooseFilter(
  page: Page,
  { label, param, value }: { label: string; param: string; value: string },
) {
  await page.getByLabel(label, { exact: true }).selectOption(value);
  await expect(page).toHaveURL((url) => url.searchParams.get(param) === value);
}

async function applyMovieFilter(
  page: Page,
  { label, param, value }: { label: string; param: string; value: string },
) {
  await page.getByRole('button', { name: /^Bộ lọc/ }).click();
  const form = page.getByRole('form', { name: 'Bộ lọc theo suất chiếu' });
  if (param === 'format') {
    await form.getByRole('button', { name: value, exact: true }).click();
  } else {
    await form.getByLabel(label, { exact: true }).selectOption(value);
  }
  await form.getByRole('button', { name: 'Áp dụng' }).click();
  await expect(form).toBeHidden();
  await expect(page).toHaveURL((url) => url.searchParams.get(param) === value);
}

test('lọc phim theo ngày, rạp, định dạng và khung giờ khớp lịch chiếu', async ({
  page,
}) => {
  const { nowShowing, target } = await loadTomorrow(page);
  const dateFilter = {
    label: 'Ngày chiếu',
    param: 'date',
    value: tomorrow,
    matches: () => true,
  };
  let expected = nowShowing;
  await page.goto('/movies');

  for (const filter of [dateFilter, ...filtersFor(target)]) {
    await applyMovieFilter(page, filter);
    expected = expected.filter(filter.matches);
    const titles = [...new Set(expected.map((row) => row.movieTitle))];
    await expect(
      page.getByText(`Tìm thấy ${titles.length} phim`, { exact: true }),
    ).toBeAttached();
    if (titles.length <= 8) {
      const shown = page.getByRole('article').getByRole('heading');
      await expect(shown).toHaveCount(titles.length);
      expect((await shown.allTextContents()).sort()).toEqual(titles.sort());
    }
  }
});

test('chọn nhiều thể loại và giữ bộ lọc khi quay lại từ trang chi tiết', async ({
  page,
}) => {
  await page.goto('/movies');
  const chips = page
    .getByRole('group', { name: 'Thể loại', exact: true })
    .locator('button[aria-pressed]');
  await chips.nth(1).click();
  await chips.nth(2).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get('genre')?.split(',').length === 2,
  );
  await expect(page.getByText(/^Tìm thấy \d+ phim$/)).toBeAttached();
  const filtered = page.url();

  await page
    .getByRole('article')
    .first()
    .getByRole('heading')
    .getByRole('link')
    .click();
  await expect(page).toHaveURL(/\/movies\/[0-9a-f-]{36}/);
  await page.getByRole('link', { name: 'Quay lại danh sách' }).click();
  await expect(page).toHaveURL(filtered);
});

test('lọc suất chiếu, chọn suất và mở đúng sơ đồ ghế', async ({ page }) => {
  const { schedule, target } = await loadTomorrow(page);
  const filters = filtersFor(target);
  const seatsPath = `/showtimes/${target.id}/seats`;

  await page.goto('/showtimes');
  const dateButton = page
    .getByRole('group', { name: 'Chọn ngày chiếu' })
    .getByRole('button', { name: `${day}/${month}` });
  await dateButton.click();
  await expect(dateButton).toHaveAttribute('aria-pressed', 'true');

  let expected = schedule;
  for (const filter of filters) {
    await chooseFilter(page, filter);
    expected = expected.filter(filter.matches);
    await expect(
      page.getByText(`${expected.length} suất chiếu`, { exact: true }),
    ).toBeAttached();
  }
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get('date') === tomorrow &&
      filters.every(
        ({ param, value }) => url.searchParams.get(param) === value,
      ),
  );
  await expect(page.getByRole('link', { name: /chọn ghế/ })).toHaveCount(
    expected.length,
  );

  // The HTTP seat map also works during polling, so check a real frame from Core.
  let receivedHeartbeat = false;
  page.on('websocket', (socket) => {
    if (new URL(socket.url()).pathname !== `/api/v1${seatsPath}/stream`) return;
    socket.on('framereceived', ({ payload }) => {
      const frame = JSON.parse(payload.toString());
      if (frame.type === 'heartbeat' && frame.showtimeId === target.id) {
        receivedHeartbeat = true;
      }
    });
  });
  const seatMapResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${seatsPath}` &&
      response.ok(),
  );
  await page.locator(`a[href="${seatsPath}"]`).click();
  const { data: seatMap } = await (await seatMapResponse).json();
  await expect(page).toHaveURL((url) => url.pathname === seatsPath);

  const info = page.getByRole('region', { name: 'Thông tin suất chiếu' });
  await expect(
    info.getByRole('heading', { name: target.movieTitle }),
  ).toBeVisible();
  await expect(
    info.getByText(`${target.cinemaName} · ${target.roomName}`),
  ).toBeVisible();
  await expect(info.getByText(target.format, { exact: true })).toBeVisible();
  await expect(info.getByText(new RegExp(startTime(target)))).toBeVisible();

  const map = page.getByRole('region', { name: 'Sơ đồ chọn ghế' });
  const seats = map.getByRole('button', { name: /^Ghế / });
  expect(seatMap.seats.length).toBeGreaterThan(0);
  await expect(seats).toHaveCount(seatMap.seats.length);
  await expect
    .poll(() => receivedHeartbeat, {
      message: 'Nhận heartbeat WebSocket của đúng suất đã chọn',
      timeout: 10_000,
    })
    .toBe(true);
  await page
    .getByRole('button', { name: 'Tăng số lượng vé Người lớn', exact: true })
    .click();
  await seats.and(page.locator(':enabled')).first().click();
  await expect(map.getByRole('button', { pressed: true })).toHaveCount(1);
});
