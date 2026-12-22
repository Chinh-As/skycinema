import { apiRequest } from '@/lib/api';
import {
  comboListSchema,
  comboResponseSchema,
  adminScheduleListSchema,
  scheduleResponseSchema,
  filmOptionsSchema,
} from '@skycinema/contracts';

export async function allOptions<T>(
  load: (
    page: number,
  ) => Promise<{ data: T[]; pagination: { pageSize: number; total: number } }>,
) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const { data, pagination } = await load(page);
    rows.push(...data);
    if (page * pagination.pageSize >= pagination.total) return rows;
  }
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
