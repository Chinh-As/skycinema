import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import {
  USER_ROLES,
  USER_STATUSES,
  type AdminCreateUserRequest,
  type AdminUpdateUserRequest,
  type AdminUpdateUserStatusRequest,
  type AuthUser,
  type UserRole,
  type UserStatus,
} from '@skycinema/contracts';
import { AdminPageHeader } from '../../../components/admin/admin-page-header';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Input } from '../../../components/ui/input';
import { Pagination } from '../../../components/ui/pagination';
import { Select } from '../../../components/ui/select';
import { Skeleton } from '../../../components/ui/skeleton';
import { Table } from '../../../components/ui/table';
import { useToast } from '../../../components/ui/toast-context';
import { ApiError } from '../../../lib/api';
import {
  createAdminUser,
  listAdminUsers,
  listCinemasForAssignment,
  updateAdminUser,
  updateAdminUserStatus,
} from '../api';
import { useAuth } from '../auth-context';
import {
  UserFormDialog,
  UserStatusDialog,
  type CinemaOption,
} from '../components/admin-user-dialogs';
import { RequireRole } from '../components/route-guards';
import {
  DEMO_CINEMA_NAMES,
  ROLE_LABELS,
  STATUS_BADGE_TONES,
  STATUS_LABELS,
} from '../labels';

const PAGE_LIMIT = 20;

function formatCinemaList(
  cinemaIds: string[],
  nameLookup: Map<string, string>,
): string {
  if (cinemaIds.length === 0) {
    return '—';
  }
  return cinemaIds.map((id) => nameLookup.get(id) ?? id.slice(0, 8)).join(', ');
}

function getApiErrorMessage(error: unknown, fallback: string): string | null {
  if (!error) {
    return null;
  }
  return error instanceof ApiError ? error.message : fallback;
}

function AdminUsersContent() {
  const { user, authenticatedRequest } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const actor = user!;
  const isManager = actor.role === 'manager';

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>(
    isManager ? 'staff' : '',
  );
  const [statusFilter, setStatusFilter] = useState<UserStatus | ''>('');
  const [cinemaFilter, setCinemaFilter] = useState('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AuthUser | null>(null);
  const [statusTarget, setStatusTarget] = useState<AuthUser | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const usersQuery = useQuery({
    queryKey: [
      'admin-users',
      {
        search: debouncedSearch,
        role: isManager ? 'staff' : roleFilter,
        status: statusFilter,
        cinemaId: cinemaFilter,
        page,
      },
    ],
    queryFn: () =>
      listAdminUsers(authenticatedRequest, {
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(isManager
          ? { role: 'staff' }
          : roleFilter
            ? { role: roleFilter }
            : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(cinemaFilter ? { cinemaId: cinemaFilter } : {}),
        page,
        limit: PAGE_LIMIT,
      }),
  });

  const cinemasQuery = useQuery({
    queryKey: ['admin-users-cinemas'],
    queryFn: () => listCinemasForAssignment(authenticatedRequest),
    staleTime: 5 * 60 * 1000,
  });

  const cinemaOptions = useMemo<CinemaOption[]>(() => {
    const map = new Map<string, string>();
    for (const [id, name] of Object.entries(DEMO_CINEMA_NAMES)) {
      map.set(id, name);
    }
    for (const cinema of cinemasQuery.data ?? []) {
      map.set(cinema.id, cinema.name);
    }
    for (const id of actor.cinemaIds) {
      if (!map.has(id)) {
        map.set(id, `Rạp (${id.slice(0, 8)}…)`);
      }
    }
    for (const row of usersQuery.data?.data ?? []) {
      for (const id of row.cinemaIds) {
        if (!map.has(id)) {
          map.set(id, `Rạp (${id.slice(0, 8)}…)`);
        }
      }
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [cinemasQuery.data, actor.cinemaIds, usersQuery.data]);

  const cinemaNameLookup = useMemo(
    () => new Map(cinemaOptions.map((c) => [c.id, c.name])),
    [cinemaOptions],
  );

  const createMutation = useMutation({
    mutationFn: (payload: AdminCreateUserRequest) =>
      createAdminUser(authenticatedRequest, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setFormOpen(false);
      toast({ variant: 'success', title: 'Đã tạo tài khoản mới' });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: AdminUpdateUserRequest;
    }) => updateAdminUser(authenticatedRequest, userId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setFormOpen(false);
      setEditingUser(null);
      toast({ variant: 'success', title: 'Đã cập nhật thông tin người dùng' });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: AdminUpdateUserStatusRequest;
    }) => updateAdminUserStatus(authenticatedRequest, userId, payload),
    onSuccess: (response) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setStatusTarget(null);
      toast({
        variant: 'success',
        title:
          response.data.status === 'locked'
            ? 'Đã khóa tài khoản và thu hồi phiên'
            : 'Đã mở khóa tài khoản',
      });
    },
  });

  const openCreateDialog = () => {
    createMutation.reset();
    updateMutation.reset();
    setEditingUser(null);
    setFormOpen(true);
  };

  const openEditDialog = (target: AuthUser) => {
    createMutation.reset();
    updateMutation.reset();
    setEditingUser(target);
    setFormOpen(true);
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setRoleFilter(isManager ? 'staff' : '');
    setStatusFilter('');
    setCinemaFilter('');
    setPage(1);
  };

  const hasActiveFilter =
    Boolean(debouncedSearch) ||
    (!isManager && Boolean(roleFilter)) ||
    Boolean(statusFilter) ||
    Boolean(cinemaFilter);

  const rows = usersQuery.data?.data ?? [];
  const total = usersQuery.data?.meta.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  const filterCinemaOptions = isManager
    ? cinemaOptions.filter((option) => actor.cinemaIds.includes(option.id))
    : cinemaOptions;

  const formServerError = editingUser
    ? getApiErrorMessage(updateMutation.error, 'Không thể cập nhật người dùng.')
    : getApiErrorMessage(createMutation.error, 'Không thể tạo tài khoản.');

  const statusServerError = getApiErrorMessage(
    statusMutation.error,
    'Không thể cập nhật trạng thái tài khoản.',
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Quản lý người dùng"
        sampleData={false}
        actions={
          <Button type="button" onClick={openCreateDialog}>
            <Plus aria-hidden="true" />
            Thêm tài khoản
          </Button>
        }
      />

      {isManager ? (
        <div
          role="status"
          className="rounded-panel border border-border bg-accent/60 px-4 py-3 text-sm text-foreground"
        >
          Bạn đang đăng nhập với quyền <strong>Quản lý rạp</strong>: chỉ được
          xem, tạo và điều chỉnh tài khoản <strong>Nhân viên</strong> thuộc cụm
          rạp được phân công.
        </div>
      ) : null}

      <div className="grid gap-3 rounded-panel border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]">
        <Input
          aria-label="Tìm theo tên hoặc email"
          type="search"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Tìm theo họ tên hoặc email…"
        />

        <Select
          aria-label="Lọc theo vai trò"
          value={isManager ? 'staff' : roleFilter}
          disabled={isManager}
          onChange={(event) => {
            setRoleFilter(event.target.value as UserRole | '');
            setPage(1);
          }}
        >
          {!isManager ? <option value="">Tất cả vai trò</option> : null}
          {(isManager ? (['staff'] as UserRole[]) : [...USER_ROLES]).map(
            (role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ),
          )}
        </Select>

        <Select
          aria-label="Lọc theo trạng thái"
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value as UserStatus | '');
            setPage(1);
          }}
        >
          <option value="">Tất cả trạng thái</option>
          {USER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Lọc theo cụm rạp"
          value={cinemaFilter}
          onChange={(event) => {
            setCinemaFilter(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả cụm rạp</option>
          {filterCinemaOptions.map((cinema) => (
            <option key={cinema.id} value={cinema.id}>
              {cinema.name}
            </option>
          ))}
        </Select>

        {hasActiveFilter ? (
          <Button type="button" variant="secondary" onClick={resetFilters}>
            Đặt lại
          </Button>
        ) : null}
      </div>

      {usersQuery.isPending ? (
        <div
          role="status"
          aria-label="Đang tải danh sách người dùng"
          className="space-y-3 rounded-panel border border-border bg-card p-4"
        >
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : usersQuery.isError ? (
        <EmptyState
          variant="error"
          title="Không thể tải danh sách người dùng"
          description={
            getApiErrorMessage(
              usersQuery.error,
              'Đã có lỗi kết nối máy chủ.',
            ) ?? undefined
          }
          action={
            <Button type="button" onClick={() => void usersQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          variant="empty"
          title="Chưa tìm thấy người dùng phù hợp"
          description="Thử thay đổi từ khóa tìm kiếm hoặc xóa bớt bộ lọc hiện tại."
          action={
            hasActiveFilter ? (
              <Button type="button" variant="secondary" onClick={resetFilters}>
                Xóa bộ lọc
              </Button>
            ) : (
              <Button type="button" onClick={openCreateDialog}>
                Thêm tài khoản
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Hiển thị <strong>{rows.length}</strong> / <strong>{total}</strong>{' '}
            tài khoản
          </p>

          <Table>
            <thead>
              <tr>
                <th>Họ và tên</th>
                <th>Email</th>
                <th>Vai trò</th>
                <th>Cụm rạp</th>
                <th>Trạng thái</th>
                <th className="text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isSelf = row.id === actor.id;
                const canManageRow = !isManager || row.role === 'staff';
                const canToggleStatus = !isSelf && canManageRow;
                return (
                  <tr key={row.id}>
                    <td>
                      <div className="font-semibold text-foreground">
                        {row.fullName}
                      </div>
                      {row.phone ? (
                        <div className="text-xs text-muted-foreground">
                          {row.phone}
                        </div>
                      ) : null}
                    </td>
                    <td className="text-muted-foreground">{row.email}</td>
                    <td>
                      <Badge tone="highlight">{ROLE_LABELS[row.role]}</Badge>
                    </td>
                    <td className="max-w-xs text-muted-foreground">
                      {formatCinemaList(row.cinemaIds, cinemaNameLookup)}
                    </td>
                    <td>
                      <Badge tone={STATUS_BADGE_TONES[row.status]}>
                        {STATUS_LABELS[row.status]}
                      </Badge>
                    </td>
                    <td>
                      <div className="flex justify-end gap-2">
                        {canManageRow ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => openEditDialog(row)}
                          >
                            Sửa
                          </Button>
                        ) : null}
                        {canToggleStatus ? (
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              row.status === 'locked' ? 'outline' : 'danger'
                            }
                            onClick={() => {
                              statusMutation.reset();
                              setStatusTarget(row);
                            }}
                          >
                            {row.status === 'locked' ? 'Mở khóa' : 'Khóa'}
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>

          <Pagination
            page={page}
            pageCount={pageCount}
            onPageChange={setPage}
            label="Phân trang danh sách người dùng"
          />
        </div>
      )}

      <UserFormDialog
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingUser(null);
        }}
        editingUser={editingUser}
        actor={actor}
        cinemaOptions={cinemaOptions}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        serverError={formServerError}
        onCreate={(payload) => createMutation.mutate(payload)}
        onUpdate={(userId, payload) =>
          updateMutation.mutate({ userId, payload })
        }
      />

      <UserStatusDialog
        key={`${statusTarget?.id ?? ''}:${Boolean(statusTarget)}`}
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        targetUser={statusTarget}
        isSubmitting={statusMutation.isPending}
        serverError={statusServerError}
        onConfirm={(userId, payload) =>
          statusMutation.mutate({ userId, payload })
        }
      />
    </div>
  );
}

export function AdminUsersPage() {
  return (
    <RequireRole allowedRoles={['admin', 'manager']}>
      <AdminUsersContent />
    </RequireRole>
  );
}

export default AdminUsersPage;
