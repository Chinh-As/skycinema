import { apiRequest } from '@/lib/api';
import {
  comboListSchema,
  cancellationPreviewSchema,
  cancelShowtimeResponseSchema,
  comboResponseSchema,
  adminScheduleListSchema,
  scheduleResponseSchema,
  filmOptionsSchema,
} from '@skycinema/contracts';

const MAX_OPTIONS_PAGES = 20;
const OPTIONS_PAGE_CONCURRENCY = 4;

export async function allOptions<T>(
  load: (
    page: number,
  ) => Promise<{ data: T[]; pagination: { pageSize: number; total: number } }>,
) {
  const first = await load(1);
  const { pageSize, total } = first.pagination;
  if (pageSize <= 0) return first.data;
  const totalPages = Math.min(MAX_OPTIONS_PAGES, Math.ceil(total / pageSize));
  if (totalPages <= 1) return first.data;
  const pages: T[][] = [first.data];
  const remainingPages: number[] = [];
  for (let page = 2; page <= totalPages; page++) {
    remainingPages.push(page);
  }
  for (
    let start = 0;
    start < remainingPages.length;
    start += OPTIONS_PAGE_CONCURRENCY
  ) {
    const batch = remainingPages.slice(start, start + OPTIONS_PAGE_CONCURRENCY);
    const results = await Promise.all(batch.map((page) => load(page)));
    pages.push(...results.map((result) => result.data));
  }
  return pages.flat();
}

export function createSchedulingApi(accessToken: string) {
  function request(path: string, method = 'GET', data?: object) {
    return apiRequest('/admin/' + path, {
      accessToken,
      method,
      body: data ? JSON.stringify(data) : undefined,
      signal: AbortSignal.timeout(10000),
    });
  }
  return {
    cancelPreview: async (id: string) =>
      cancellationPreviewSchema.parse(
        await request('showtimes/' + id + '/cancel-preview'),
      ).data,
    cancel: async (id: string, reason: string) =>
      cancelShowtimeResponseSchema.parse(
        await request('showtimes/' + id + '/cancel', 'POST', { reason }),
      ),
    films: () =>
      allOptions(async (page) =>
        filmOptionsSchema.parse(
          await request('showtimes/films?pageSize=100&page=' + page),
        ),
      ),
    list: async (params: URLSearchParams) =>
      adminScheduleListSchema.parse(await request('showtimes?' + params)),
    combos: async (params: URLSearchParams) =>
      comboListSchema.parse(await request('combos?' + params)),
    save: async (
      resource: 'showtimes' | 'combos' | 'prices',
      body: object,
      id?: string,
    ) => {
      const path =
        resource === 'prices'
          ? 'showtimes/' + id + '/prices'
          : resource + (id ? '/' + id : '');
      const result = await request(
        path,
        resource === 'prices' ? 'PUT' : id ? 'PATCH' : 'POST',
        body,
      );
      return resource === 'combos'
        ? comboResponseSchema.parse(result)
        : scheduleResponseSchema.parse(result);
    },
  };
}
