import { expect, test, type Page } from '@playwright/test';
import type { AssistantIntent } from '../../packages/contracts/src/assistant';
import { movieListResponseSchema } from '../../packages/contracts/src/movies';

const ASK_PATH = '**/api/v1/assistant/**';

async function firstBookableMovie(page: Page) {
  const response = await page.request.get(
    '/api/v1/movies?releaseState=now-showing&pageSize=100',
  );
  const { data } = movieListResponseSchema.parse(await response.json());
  const movie = data.find((item) => item.nextShowtime);
  if (!movie) throw new Error('Không có phim đang chiếu còn suất');
  return movie;
}

async function openAssistant(page: Page) {
  await page.getByRole('button', { name: 'Hỏi Mây, trợ lý SkyCinema' }).click();
  const panel = page.getByRole('dialog', { name: 'Mây', exact: true });
  await expect(panel).toBeVisible();
  return panel;
}

test.use({ reducedMotion: 'reduce' });

test('Mây trả lời theo từ khóa khi AI không hoạt động và mở đúng sơ đồ ghế', async ({
  page,
}) => {
  await page.route(ASK_PATH, (route) =>
    route.fulfill({
      status: 503,
      json: {
        error: { code: 'ASSISTANT_UNAVAILABLE', message: 'AI tạm ngừng' },
      },
    }),
  );
  const movie = await firstBookableMovie(page);
  await page.goto(`/movies/${movie.id}`);
  const panel = await openAssistant(page);
  await panel
    .getByRole('button', { name: 'Phim này còn suất nào?' })
    .first()
    .click();

  const chat = panel.getByRole('log', { name: 'Hội thoại với Mây' });
  await expect(chat.getByText(/theo từ khóa/)).toBeVisible();
  const card = chat.getByRole('article', { name: movie.title });
  await expect(card).toBeVisible();
  await card.getByRole('link', { name: /^Chọn ghế lúc/ }).click();
  await expect(page).toHaveURL(/\/showtimes\/[0-9a-f-]{36}\/seats$/);
  await expect(
    page
      .getByRole('region', { name: 'Thông tin suất chiếu' })
      .getByRole('heading', { name: movie.title }),
  ).toBeVisible();
});

test('Mây dùng kết quả AI, gửi kèm câu trước và xóa được hội thoại', async ({
  page,
}) => {
  const movie = await firstBookableMovie(page);
  const questions: { question: string; conversation?: unknown[] }[] = [];
  const intent: AssistantIntent = {
    kind: 'recommend',
    movieId: null,
    cinemaId: null,
    date: null,
    timeSlot: null,
    format: null,
    movieIds: [movie.id],
    age: null,
    language: 'vi',
    reply: 'Mây nghĩ bạn sẽ thích phim này.',
    suggestions: ['Phim này dài bao lâu?'],
  };
  await page.route(ASK_PATH, (route) => {
    questions.push(route.request().postDataJSON());
    return route.fulfill({ json: { data: intent } });
  });

  await page.goto('/movies');
  const panel = await openAssistant(page);
  const input = panel.getByLabel('Câu hỏi cho Mây');
  const chat = panel.getByRole('log', { name: 'Hội thoại với Mây' });

  await input.fill('Gợi ý cho mình một phim hợp gu');
  await panel.getByRole('button', { name: 'Gửi câu hỏi' }).click();
  await expect(chat.getByText(intent.reply!)).toBeVisible();
  await expect(chat.getByText(movie.title).first()).toBeVisible();

  await input.fill('Còn phim nào giống vậy không?');
  await input.press('Enter');
  await expect.poll(() => questions.length).toBe(2);
  expect(questions[0]!.conversation).toBeUndefined();
  expect(questions[1]!.conversation).toHaveLength(1);

  await expect(chat.getByText('Mây đang tra cứu…')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Tùy chọn hội thoại' }).click();
  await panel.getByRole('button', { name: 'Xóa hội thoại' }).click();
  await expect(chat.getByText(intent.reply!)).toHaveCount(0);
  await panel.getByRole('button', { name: 'Thu nhỏ trợ lý Mây' }).click();
  await expect(panel).toBeHidden();
});
