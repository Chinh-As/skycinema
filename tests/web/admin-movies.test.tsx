// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminMovieDto } from '@skycinema/contracts';

const mocks = vi.hoisted(() => ({ apiRequest: vi.fn(), toast: vi.fn() }));

vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => ({ user: { role: 'admin' }, accessToken: 'admin-token' }),
}));
vi.mock('../../apps/web/src/components/ui/toast-context', () => ({
  useToast: () => ({ toast: mocks.toast }),
}));
vi.mock('../../apps/web/src/lib/api', async (load) => ({
  ...(await load<typeof import('../../apps/web/src/lib/api')>()),
  apiRequest: (...args: unknown[]) => mocks.apiRequest(...args),
}));

import AdminMoviesPage from '../../apps/web/src/features/movies/admin/admin-movies-page';
import AdminGenresPage from '../../apps/web/src/features/movies/admin/admin-genres-page';
import { ApiError } from '../../apps/web/src/lib/api';

const genre = {
  id: '00000000-0000-4000-8000-000000000211',
  name: 'Tâm lý',
  slug: 'tam-ly',
};
const movie: AdminMovieDto = {
  id: '00000000-0000-4000-8000-000000000301',
  title: 'Mùa Hoa Đá',
  originalTitle: 'Stone Flowers',
  description: 'Một câu chuyện trên cao nguyên.',
  durationMinutes: 118,
  releaseDate: '2026-12-20',
  ageRating: 'T18',
  status: 'active',
  releaseState: 'now-showing',
  posterUrl: null,
  backdropUrl: null,
  trailerUrl: null,
  director: null,
  cast: null,
  featuredRank: 3,
  genres: [genre],
  showtimeCount: 9,
  upcomingShowtimeCount: 4,
  upcomingBookingCount: 2,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

let current: AdminMovieDto;
let onPatch: (body: object) => void;

function patches() {
  return mocks.apiRequest.mock.calls
    .filter(([, options]) => options.method === 'PATCH')
    .map(([path, options]) => [path, JSON.parse(options.body)]);
}

beforeEach(() => {
  current = movie;
  onPatch = (body) => {
    current = { ...current, ...body };
  };
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  mocks.apiRequest.mockImplementation(
    async (path: string, options: { method: string; body?: string }) => {
      if (path === '/admin/genres') {
        return {
          data: [
            { ...genre, movieCount: 1 },
            {
              id: '00000000-0000-4000-8000-000000000212',
              name: 'Viễn tưởng',
              slug: 'vien-tuong',
              movieCount: 0,
            },
          ],
        };
      }
      if (options.method === 'PATCH') onPatch(JSON.parse(options.body!));
      if (path.startsWith('/admin/movies?')) {
        return {
          data: [current],
          pagination: { page: 1, pageSize: 5, total: 1 },
        };
      }
      return { data: current };
    },
  );
});

afterEach(() => {
  cleanup();
  mocks.apiRequest.mockReset();
  mocks.toast.mockReset();
});

function renderAt(url: string) {
  const router = createMemoryRouter(
    [
      { path: '/admin/movies', element: <AdminMoviesPage /> },
      { path: '/admin/genres', element: <AdminGenresPage /> },
      { path: '/admin', element: <Link to="/admin/movies">Phim</Link> },
    ],
    { initialEntries: ['/admin', url], initialIndex: 1 },
  );
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

async function openPage(url = '/admin/movies') {
  renderAt(url);
  return within(await screen.findByRole('table'));
}

function listQuery() {
  const [path] = mocks.apiRequest.mock.calls
    .filter(([url]) => url.startsWith('/admin/movies?'))
    .at(-1)!;
  return Object.fromEntries(new URLSearchParams(path.split('?')[1]));
}

describe('movie list', () => {
  it('shows upcoming showtimes and missing media', async () => {
    const table = await openPage();
    expect(table.getByText('4 suất')).toBeInTheDocument();
    expect(table.getByText('Thiếu poster')).toBeInTheDocument();
    expect(table.getByText('Thiếu trailer')).toBeInTheDocument();
  });

  it('filters by condition, sorts and loads 10 movies a page', async () => {
    await openPage();
    expect(listQuery()).toEqual({ page: '1', pageSize: '10' });
    fireEvent.change(screen.getByLabelText('Tình trạng'), {
      target: { value: 'no-showtimes' },
    });
    await waitFor(() =>
      expect(listQuery()).toMatchObject({ condition: 'no-showtimes' }),
    );
    fireEvent.change(screen.getByLabelText('Sắp xếp'), {
      target: { value: 'title' },
    });
    await waitFor(() =>
      expect(listQuery()).toMatchObject({
        condition: 'no-showtimes',
        sort: 'title',
      }),
    );
  });
});

describe('unsaved movie form', () => {
  const openForm = async () => {
    const router = renderAt('/admin/movies');
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm phim' }));
    const form = within(await screen.findByRole('dialog'));
    return { form, router };
  };
  const question = { name: 'Bỏ thay đổi chưa lưu?' };

  it('closes at once when nothing changed', async () => {
    const { form } = await openForm();
    fireEvent.click(form.getByRole('button', { name: 'Hủy' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('asks before closing and keeps the text', async () => {
    const { form } = await openForm();
    const director = form.getByLabelText('Đạo diễn');
    fireEvent.input(director, { target: { value: 'Trấn Thành' } });
    fireEvent.click(form.getByRole('button', { name: 'Hủy' }));
    fireEvent.click(
      within(await screen.findByRole('dialog', question)).getByRole('button', {
        name: 'Tiếp tục sửa',
      }),
    );
    expect(director).toHaveValue('Trấn Thành');

    fireEvent.click(form.getByRole('button', { name: 'Đóng' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ thay đổi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('asks before the Back button leaves the page', async () => {
    const { form, router } = await openForm();
    fireEvent.input(form.getByLabelText('Đạo diễn'), {
      target: { value: 'Trấn Thành' },
    });
    await act(() => router.navigate(-1));
    const dialog = within(await screen.findByRole('dialog', question));
    expect(router.state.location.pathname).toBe('/admin/movies');
    fireEvent.click(dialog.getByRole('button', { name: 'Bỏ thay đổi' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
  });
});

describe('genre list', () => {
  it('links to the movies of a genre and finds unused genres', async () => {
    const table = await openPage('/admin/genres');
    expect(table.getByRole('link', { name: /1 phim Tâm lý/ })).toHaveAttribute(
      'href',
      `/admin/movies?genre=${genre.id}`,
    );
    fireEvent.change(screen.getByLabelText('Số phim'), {
      target: { value: 'empty' },
    });
    expect(table.getByRole('cell', { name: 'Viễn tưởng' })).toBeInTheDocument();
    expect(table.queryByRole('cell', { name: 'Tâm lý' })).toBeNull();
  });
});

describe('quick edit in the movie list', () => {
  it('saves only the age rating that was picked', async () => {
    const table = await openPage();
    fireEvent.change(table.getByLabelText('Nhãn tuổi của Mùa Hoa Đá'), {
      target: { value: 'T13' },
    });
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Đã đổi nhãn tuổi thành T13' }),
      ),
    );
    expect(patches()).toEqual([
      [`/admin/movies/${movie.id}`, { ageRating: 'T13' }],
    ]);
    expect(table.getByLabelText('Nhãn tuổi của Mùa Hoa Đá')).toHaveValue('T13');
  });

  it('clears the featured rank with null', async () => {
    const table = await openPage();
    const select = table.getByLabelText('Thứ tự nổi bật của Mùa Hoa Đá');
    expect(select).toHaveValue('3');
    fireEvent.change(select, { target: { value: '' } });
    await waitFor(() =>
      expect(patches()).toEqual([
        [`/admin/movies/${movie.id}`, { featuredRank: null }],
      ]),
    );
    await waitFor(() => expect(select).toHaveValue(''));
  });

  it('shows the saved value again when saving fails', async () => {
    onPatch = () => {
      throw new ApiError({ status: 500, code: 'X', message: 'Lỗi máy chủ' });
    };
    const table = await openPage();
    const select = table.getByLabelText('Nhãn tuổi của Mùa Hoa Đá');
    fireEvent.change(select, { target: { value: 'P' } });
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'error',
          description: 'Lỗi máy chủ',
        }),
      ),
    );
    expect(select).toHaveValue('T18');
  });
});

describe('deactivating a movie', () => {
  it('states how many showtimes and paid bookings are affected', async () => {
    const table = await openPage();
    fireEvent.click(table.getByRole('button', { name: /Ngừng hoạt động/ }));
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Ngừng hoạt động phim?' }),
    );
    expect(
      await dialog.findByText(/4 suất sắp chiếu đang mở bán sẽ ẩn theo/),
    ).toHaveTextContent('2 đơn đã thanh toán');
    expect(patches()).toEqual([]);
    fireEvent.click(dialog.getByRole('button', { name: 'Ngừng hoạt động' }));
    await waitFor(() =>
      expect(patches()).toEqual([
        [`/admin/movies/${movie.id}`, { status: 'inactive' }],
      ]),
    );
  });

  it('counts again when the dialog opens', async () => {
    const table = await openPage();
    current = { ...movie, upcomingShowtimeCount: 0, upcomingBookingCount: 0 };
    fireEvent.click(table.getByRole('button', { name: /Ngừng hoạt động/ }));
    expect(
      await screen.findByText('Phim không có suất sắp chiếu nào đang mở bán.'),
    ).toBeInTheDocument();
  });
});

describe('movie form', () => {
  it('warns about an existing title but still lets admins save', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm phim' }));
    const form = within(await screen.findByRole('dialog'));
    fireEvent.change(form.getByLabelText(/Tên phim/), {
      target: { value: '  stone flowers ' },
    });
    expect(
      await form.findByText(/Đã có phim Mùa Hoa Đá/, {}, { timeout: 2000 }),
    ).toHaveTextContent('khởi chiếu 20/12/2026 (Đang hoạt động)');
    expect(form.getByRole('button', { name: 'Thêm phim' })).toBeEnabled();
  });

  it('does not warn about the movie being edited', async () => {
    const table = await openPage();
    fireEvent.click(table.getByRole('button', { name: /^Sửa/ }));
    const form = within(await screen.findByRole('dialog'));
    await waitFor(() =>
      expect(
        mocks.apiRequest.mock.calls.some(([path]) => path.includes('q=')),
      ).toBe(true),
    );
    expect(form.queryByText(/Đã có phim/)).toBeNull();
  });

  it('shows the release date conflict next to the field', async () => {
    const message = 'Phim đã có suất chiếu từ 28/12/2026.';
    onPatch = () => {
      throw new ApiError({
        status: 409,
        code: 'RELEASE_AFTER_SHOWTIME',
        message,
      });
    };
    const table = await openPage();
    fireEvent.click(table.getByRole('button', { name: /^Sửa/ }));
    const form = within(await screen.findByRole('dialog'));
    const date = form.getByLabelText(/Ngày khởi chiếu/);
    fireEvent.change(date, { target: { value: '2027-02-01' } });
    fireEvent.click(form.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await form.findByText(message)).toBeInTheDocument();
    expect(date).toHaveAttribute('aria-invalid', 'true');
  });

  it('warns when the form hides a movie that still has showtimes', async () => {
    const table = await openPage();
    fireEvent.click(table.getByRole('button', { name: /^Sửa/ }));
    const form = within(await screen.findByRole('dialog'));
    fireEvent.change(form.getByLabelText(/Trạng thái/), {
      target: { value: 'draft' },
    });
    expect(
      await form.findByText(/4 suất sắp chiếu đang mở bán sẽ ẩn theo/),
    ).toBeInTheDocument();
  });
});
