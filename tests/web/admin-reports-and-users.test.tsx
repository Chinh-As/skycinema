// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import type { ReactNode } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser, ReportsSummaryQuery } from '@skycinema/contracts';
import AdminReportsPage from '../../apps/web/src/features/reports/pages/admin-reports-page';
import AdminUsersPage from '../../apps/web/src/features/admin-users/pages/admin-users-page';

const cinemaA = '22222222-2222-4222-8222-222222222222';
const cinemaB = '33333333-3333-4333-8333-333333333333';

const summaryData = {
  kpis: {
    revenueVnd: 5_000_000,
    ticketsSold: 42,
    occupancyRatePct: 62.5,
    comboRevenueVnd: 1_200_000,
    comboAttachRatePct: 35.5,
  },
  series: [
    {
      period: '2026-12-20',
      revenueVnd: 1_000_000,
      ticketsSold: 10,
      comboRevenueVnd: 200_000,
    },
  ],
  topMovies: [
    {
      movieId: 'movie-1',
      title: 'Interstellar',
      revenueVnd: 3_000_000,
      ticketsSold: 25,
    },
  ],
  topCinemas: [
    {
      cinemaId: cinemaA,
      name: 'SkyCinema Nguyễn Trãi',
      revenueVnd: 2_500_000,
      ticketsSold: 20,
    },
    {
      cinemaId: cinemaB,
      name: 'SkyCinema Cầu Giấy',
      revenueVnd: 1_500_000,
      ticketsSold: 12,
    },
  ],
};

const reportMocks = vi.hoisted(() => ({
  useReportsSummary: vi.fn(),
  downloadReportsCsv: vi.fn(),
}));

vi.mock('../../apps/web/src/features/auth/auth-context', () => ({
  useAuth: () => ({
    accessToken: 'admin-token',
    user: { id: 'admin-1', role: 'admin', cinemaIds: [] },
  }),
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  ),
  BarChart: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  CartesianGrid: () => <div />,
  XAxis: () => <div />,
  YAxis: () => <div />,
  Tooltip: () => <div />,
  Bar: () => <div />,
}));

vi.mock('../../apps/web/src/features/reports/hooks', () => ({
  useReportFilters: () => ({
    data: {
      cinemas: summaryData.topCinemas,
      movies: [
        {
          movieId: '00000000-0000-4000-8000-000000000301',
          title: 'Mùa Hoa Đá',
        },
      ],
    },
    isError: false,
  }),
  useReportsSummary: (...args: unknown[]) =>
    reportMocks.useReportsSummary(...args),
}));

vi.mock('../../apps/web/src/features/reports/api', () => ({
  downloadReportsCsv: (...args: unknown[]) =>
    reportMocks.downloadReportsCsv(...args),
}));

const userMocks = vi.hoisted(() => ({
  useAdminUsers: vi.fn(),
  roleMutation: vi.fn(),
  statusMutation: vi.fn(),
  updateAdminUserRole: vi.fn(),
  updateAdminUserStatus: vi.fn(),
}));

vi.mock('../../apps/web/src/features/admin-users/hooks', () => ({
  useAdminUsers: (...args: unknown[]) => userMocks.useAdminUsers(...args),
  useUpdateUserRole: () => ({
    mutate: userMocks.roleMutation,
    mutateAsync: userMocks.updateAdminUserRole,
    isPending: false,
  }),
  useUpdateUserStatus: () => ({
    mutate: userMocks.statusMutation,
    mutateAsync: userMocks.updateAdminUserStatus,
    isPending: false,
  }),
}));

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'staff@example.com',
    fullName: 'Nguyễn Văn Nhân',
    phone: null,
    role: 'staff',
    status: 'active',
    cinemaIds: [cinemaA],
    emailVerifiedAt: '2026-12-20T08:00:00.000Z',
    createdAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  };
}

function usersPage(
  users: AuthUser[],
  meta: { page: number; limit: number; total: number } = {
    page: 1,
    limit: 20,
    total: users.length,
  },
) {
  return {
    data: { data: users, meta },
    isPending: false,
    isError: false,
  };
}

describe('AdminReportsPage', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.resetAllMocks();
  });

  it('renders KPIs, top movies, and top cinemas', () => {
    reportMocks.useReportsSummary.mockReturnValue({
      data: summaryData,
      isError: false,
      isPending: false,
    });

    render(<AdminReportsPage />);

    expect(screen.getByText('Tổng doanh thu')).toBeInTheDocument();
    expect(screen.getByText(/5\.000\.000/)).toBeInTheDocument();
    expect(screen.getByText('Vé đã bán')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('Tỷ lệ lấp đầy')).toBeInTheDocument();
    expect(screen.getByText('62.5%')).toBeInTheDocument();
    expect(screen.getByText('Doanh thu combo')).toBeInTheDocument();
    expect(screen.getByText(/1\.200\.000/)).toBeInTheDocument();
    expect(screen.getByText('Tỷ lệ kèm combo')).toBeInTheDocument();
    expect(screen.getByText('35.5%')).toBeInTheDocument();
    expect(screen.getByText('Interstellar')).toBeInTheDocument();
    expect(screen.getAllByText('SkyCinema Nguyễn Trãi').length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText('SkyCinema Cầu Giấy').length).toBeGreaterThan(0);
  });

  it('queries a filtered summary while preserving the other cinema options', () => {
    reportMocks.useReportsSummary.mockImplementation(
      (query: ReportsSummaryQuery) => ({
        data: query.cinemaId
          ? { ...summaryData, topCinemas: [summaryData.topCinemas[0]] }
          : summaryData,
        isError: false,
        isPending: false,
      }),
    );

    render(<AdminReportsPage />);

    const select = screen.getByLabelText('Cụm rạp');
    expect(
      screen.getByRole('option', { name: 'SkyCinema Cầu Giấy' }),
    ).toBeInTheDocument();

    fireEvent.change(select, { target: { value: cinemaA } });

    expect(reportMocks.useReportsSummary.mock.calls.at(-1)?.[0]).toEqual({
      from: expect.any(String),
      to: expect.any(String),
      granularity: 'day',
      cinemaId: cinemaA,
    });
    expect(
      screen.getByRole('option', { name: 'SkyCinema Nguyễn Trãi' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'SkyCinema Cầu Giấy' }),
    ).toBeInTheDocument();
  });

  it('keeps the full movie list and passes the chosen ID to the summary and export', () => {
    const movieId = '00000000-0000-4000-8000-000000000301';
    reportMocks.useReportsSummary.mockReturnValue({
      data: {
        ...summaryData,
        kpis: {
          ...summaryData.kpis,
          occupiedSeats: 3,
          totalCapacity: 9,
          occupancyRatePct: 33.3,
        },
      },
      isError: false,
      isPending: false,
    });
    reportMocks.downloadReportsCsv.mockResolvedValue(undefined);
    render(<AdminReportsPage />);
    expect(screen.getByText('3 / 9 chỗ')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Cụm rạp'), {
      target: { value: cinemaA },
    });
    fireEvent.change(screen.getByLabelText('Phim'), {
      target: { value: movieId },
    });
    expect(reportMocks.useReportsSummary.mock.calls.at(-1)?.[0]).toMatchObject({
      movieId,
      cinemaId: cinemaA,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }));
    expect(reportMocks.downloadReportsCsv).toHaveBeenCalledWith(
      expect.objectContaining({ movieId, cinemaId: cinemaA }),
      'admin-token',
    );
    fireEvent.change(screen.getByLabelText('Phim'), { target: { value: '' } });
    expect(
      reportMocks.useReportsSummary.mock.calls.at(-1)?.[0].movieId,
    ).toBeUndefined();
  });

  it('exports CSV and shows an error alert when exporting fails', async () => {
    reportMocks.useReportsSummary.mockReturnValue({
      data: summaryData,
      isError: false,
      isPending: false,
    });
    reportMocks.downloadReportsCsv.mockRejectedValueOnce(
      new Error('Không thể xuất báo cáo CSV lúc này.'),
    );

    render(<AdminReportsPage />);

    fireEvent.click(screen.getByRole('button', { name: /Xuất CSV/ }));

    expect(reportMocks.downloadReportsCsv).toHaveBeenCalledWith(
      expect.objectContaining({
        from: expect.any(String),
        to: expect.any(String),
      }),
      'admin-token',
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không thể xuất báo cáo CSV lúc này.');
    expect(screen.getByRole('button', { name: /Xuất CSV/ })).toBeEnabled();
  });

  it('shows an error alert when the summary query fails', () => {
    reportMocks.useReportsSummary.mockReturnValue({
      data: undefined,
      isError: true,
      isPending: false,
    });

    render(<AdminReportsPage />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Không thể tải báo cáo. Vui lòng kiểm tra khoảng ngày và thử lại.',
    );
    expect(screen.getByRole('button', { name: /Xuất CSV/ })).toBeDisabled();
  });

  it('disables the summary query and suppresses duplicate query errors when from > to', () => {
    reportMocks.useReportsSummary.mockReturnValue({
      data: undefined,
      isError: true,
      isPending: false,
    });

    render(<AdminReportsPage />);

    fireEvent.change(screen.getByLabelText('Từ ngày'), {
      target: { value: '2026-12-25' },
    });
    fireEvent.change(screen.getByLabelText('Đến ngày'), {
      target: { value: '2026-12-20' },
    });

    expect(reportMocks.useReportsSummary.mock.calls.at(-1)?.[1]).toEqual({
      enabled: false,
    });
    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent(
      'Ngày bắt đầu không được lớn hơn ngày kết thúc.',
    );
    expect(screen.queryByText(/Không thể tải báo cáo/)).toBeNull();
  });
});

describe('AdminUsersPage', () => {
  beforeEach(() => {
    userMocks.roleMutation.mockReset();
    userMocks.statusMutation.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders loading, error, and empty states', () => {
    userMocks.useAdminUsers.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
    });
    const { rerender } = render(<AdminUsersPage />);
    expect(
      screen.getByText('Đang tải danh sách người dùng…'),
    ).toBeInTheDocument();

    userMocks.useAdminUsers.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
    });
    rerender(<AdminUsersPage />);
    expect(
      screen.getByText('Không thể tải danh sách người dùng.'),
    ).toBeInTheDocument();

    userMocks.useAdminUsers.mockReturnValue(usersPage([]));
    rerender(<AdminUsersPage />);
    expect(
      screen.getByText('Không tìm thấy tài khoản phù hợp.'),
    ).toBeInTheDocument();
  });

  it('renders user rows with role and status controls', () => {
    const staff = makeUser();
    const locked = makeUser({
      id: '22222222-2222-4222-8222-222222222222',
      email: 'customer@example.com',
      fullName: 'Trần Thị Khách',
      role: 'customer',
      status: 'locked',
      cinemaIds: [],
    });
    userMocks.useAdminUsers.mockReturnValue(usersPage([staff, locked]));

    render(<AdminUsersPage />);

    expect(screen.getByText('Nguyễn Văn Nhân')).toBeInTheDocument();
    expect(screen.getByText('staff@example.com')).toBeInTheDocument();
    expect(screen.getByText('customer@example.com')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Hoạt động')).toBeInTheDocument();
    expect(within(table).getByText('Đã khóa')).toBeInTheDocument();
    expect(screen.getByText('1 rạp')).toBeInTheDocument();
    expect(screen.getByLabelText('Vai trò của staff@example.com')).toHaveValue(
      'staff',
    );
    expect(screen.getByRole('button', { name: 'Khóa' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mở khóa' })).toBeInTheDocument();
  });

  it('queries with updated filters and resets the page to 1', () => {
    const staff = makeUser();
    userMocks.useAdminUsers.mockReturnValue(
      usersPage([staff], { page: 1, limit: 20, total: 100 }),
    );

    render(<AdminUsersPage />);
    expect(userMocks.useAdminUsers.mock.calls.at(-1)?.[0]).toMatchObject({
      page: 1,
      pageSize: 20,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(userMocks.useAdminUsers.mock.calls.at(-1)?.[0]).toMatchObject({
      page: 2,
    });

    fireEvent.change(
      screen.getByPlaceholderText('Tìm theo email hoặc họ tên…'),
      { target: { value: 'nguyen' } },
    );
    expect(userMocks.useAdminUsers.mock.calls.at(-1)?.[0]).toMatchObject({
      page: 1,
      search: 'nguyen',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    fireEvent.change(screen.getByLabelText('Lọc theo vai trò'), {
      target: { value: 'manager' },
    });
    expect(userMocks.useAdminUsers.mock.calls.at(-1)?.[0]).toMatchObject({
      page: 1,
      role: 'manager',
      search: 'nguyen',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    fireEvent.change(screen.getByLabelText('Lọc theo trạng thái'), {
      target: { value: 'locked' },
    });
    expect(userMocks.useAdminUsers.mock.calls.at(-1)?.[0]).toMatchObject({
      page: 1,
      role: 'manager',
      status: 'locked',
    });
  });

  it('updates a user role with the existing cinema assignments', () => {
    const staff = makeUser();
    userMocks.useAdminUsers.mockReturnValue(usersPage([staff]));

    render(<AdminUsersPage />);
    fireEvent.change(screen.getByLabelText('Vai trò của staff@example.com'), {
      target: { value: 'manager' },
    });

    expect(userMocks.roleMutation).toHaveBeenCalledWith({
      userId: staff.id,
      payload: { role: 'manager', cinemaIds: staff.cinemaIds },
    });
  });

  it('locks and unlocks users through the status mutation', () => {
    const staff = makeUser();
    const locked = makeUser({
      id: '22222222-2222-4222-8222-222222222222',
      email: 'customer@example.com',
      fullName: 'Trần Thị Khách',
      role: 'customer',
      status: 'locked',
      cinemaIds: [],
    });
    userMocks.useAdminUsers.mockReturnValue(usersPage([staff, locked]));

    render(<AdminUsersPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Khóa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở khóa' }));

    expect(userMocks.statusMutation).toHaveBeenNthCalledWith(1, {
      userId: staff.id,
      payload: { status: 'locked', lockedReason: 'Khóa bởi quản trị viên' },
    });
    expect(userMocks.statusMutation).toHaveBeenNthCalledWith(2, {
      userId: locked.id,
      payload: { status: 'active', lockedReason: null },
    });
  });
});
