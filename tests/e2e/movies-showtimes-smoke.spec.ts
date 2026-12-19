import { expect, test, type Page } from '@playwright/test';
import {
  scheduleListSchema,
  type ScheduleItem,
} from '../../packages/contracts/src/scheduling';
import { movieListResponseSchema } from '../../packages/contracts/src/movies';

const CINEMA = {
  id: '00000000-0000-4000-8000-000000000402',
  name: 'SkyCinema Thủ Đức',
};
const FORMAT = 'IMAX';
const EVENING = { value: 'evening', fromHour: 17, toHour: 22 };
const SEATS_PER_ROOM = 44;
const DAY_MS = 24 * 60 * 60_000;

const vietnamDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
});
const vietnamHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  hourCycle: 'h23',
});

const tomorrow = vietnamDate.format(Date.now() + DAY_MS);
const [, month, day] = tomorrow.split('-');

const filterSteps = [
  {
    label: 'Rạp',
    param: 'cinema',
    value: CINEMA.id,
    matches: (row: ScheduleItem) => row.cinemaId === CINEMA.id,
  },
  {
    label: 'Ngày chiếu',
    param: 'date',
    value: tomorrow,
    matches: (row: ScheduleItem) =>
      vietnamDate.format(new Date(row.startsAtIso)) === tomorrow,
  },
  {
    label: 'Định dạng',
    param: 'format',
    value: FORMAT,
    matches: (row: ScheduleItem) => row.format === FORMAT,
  },
  {
    label: 'Khung giờ',
    param: 'slot',
    value: EVENING.value,
    matches: (row: ScheduleItem) => {
      const hour = Number(vietnamHour.format(new Date(row.startsAtIso)));
      return hour >= EVENING.fromHour && hour < EVENING.toHour;
    },
  },
];

async function loadCinemaSchedule(page: Page) {
  const response = await page.request.get(
    `/api/v1/showtimes?cinemaId=${CINEMA.id}&pageSize=100`,
  );
  expect(response.ok()).toBe(true);
  const schedule = scheduleListSchema.parse(await response.json());
  expect(schedule.pagination.total).toBe(schedule.data.length);
  return schedule.data;
}

async function chooseFilter(page: Page, step: (typeof filterSteps)[number]) {
  await page.getByLabel(step.label, { exact: true }).selectOption(step.value);
  await expect(page).toHaveURL(
    (url) => url.searchParams.get(step.param) === step.value,
  );
}

test('lọc phim theo rạp, ngày, định dạng và khung giờ khớp lịch chiếu', async ({
  page,
}) => {
  const nowShowing = movieListResponseSchema.parse(
    await (
      await page.request.get(
        '/api/v1/movies?releaseState=now-showing&pageSize=100',
      )
    ).json(),
  );
  const nowShowingIds = new Set(nowShowing.data.map((movie) => movie.id));
  let expected = (await loadCinemaSchedule(page)).filter((row) =>
    nowShowingIds.has(row.movieId),
  );
  await page.goto('/movies');

  for (const step of filterSteps) {
    await chooseFilter(page, step);
    expected = expected.filter(step.matches);
    const titles = [...new Set(expected.map((row) => row.movieTitle))];
    expect(titles.length).toBeGreaterThan(0);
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

test('lọc suất chiếu, chọn suất và mở đúng sơ đồ ghế', async ({ page }) => {
  const schedule = await loadCinemaSchedule(page);
  const matching = schedule.filter((row) =>
    filterSteps.every((step) => step.matches(row)),
  );
  expect(matching).toHaveLength(1);
  const [showtime] = matching;
  const seatsPath = `/showtimes/${showtime.id}/seats`;

  await page.goto('/showtimes');
  const dateButton = page
    .getByRole('group', { name: 'Chọn ngày chiếu' })
    .getByRole('button', { name: `${day}/${month}` });
  await dateButton.click();
  await expect(dateButton).toHaveAttribute('aria-pressed', 'true');

  const [cinemaStep, dateStep, formatStep, slotStep] = filterSteps;
  let expected = schedule.filter(dateStep.matches);
  for (const step of [cinemaStep, formatStep, slotStep]) {
    await chooseFilter(page, step);
    expected = expected.filter(step.matches);
    await expect(
      page.getByText(`${expected.length} suất chiếu`, { exact: true }),
    ).toBeAttached();
  }
  await expect(page).toHaveURL((url) =>
    filterSteps.every(
      ({ param, value }) => url.searchParams.get(param) === value,
    ),
  );

  const showtimeLink = page.getByRole('link', { name: /chọn ghế/ });
  await expect(showtimeLink).toHaveCount(1);
  await expect(showtimeLink).toHaveAttribute('href', seatsPath);

  const seatMapResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1${seatsPath}` &&
      response.ok(),
  );
  await showtimeLink.click();
  await seatMapResponse;
  await expect(page).toHaveURL((url) => url.pathname === seatsPath);

  const info = page.getByRole('region', { name: 'Thông tin suất chiếu' });
  await expect(
    info.getByRole('heading', { name: showtime.movieTitle }),
  ).toBeVisible();
  await expect(
    info.getByText(`${CINEMA.name} · ${showtime.roomName}`),
  ).toBeVisible();
  await expect(info.getByText(FORMAT, { exact: true })).toBeVisible();
  await expect(info.getByText(/18:00/)).toBeVisible();

  const seats = page
    .getByRole('region', { name: 'Sơ đồ chọn ghế' })
    .getByRole('button', { name: /^Ghế / });
  await expect(seats).toHaveCount(SEATS_PER_ROOM);
  const firstFreeSeat = seats.and(page.locator(':enabled')).first();
  await firstFreeSeat.click();
  await expect(
    page
      .getByRole('region', { name: 'Sơ đồ chọn ghế' })
      .getByRole('button', { pressed: true }),
  ).toHaveCount(1);
});
