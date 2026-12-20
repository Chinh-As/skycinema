import { useState } from 'react';
import type { UserRole, UserStatus } from '@skycinema/contracts';
import { AdminPageHeader } from '../../../components/admin/admin-page-header';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Pagination } from '../../../components/ui/pagination';
import { Select } from '../../../components/ui/select';
import {
  useAdminUsers,
  useUpdateUserRole,
  useUpdateUserStatus,
} from '../hooks';

const ROLE_LABELS: Record<UserRole, string> = {
  customer: 'Khách hàng',
  staff: 'Nhân viên',
  manager: 'Quản lý rạp',
  admin: 'Quản trị viên',
};

const STATUS_LABELS: Record<UserStatus, string> = {
  active: 'Hoạt động',
  pending_verification: 'Chờ xác thực',
  locked: 'Đã khóa',
};

export default function AdminUsersPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [statusFilter, setStatusFilter] = useState<UserStatus | ''>('');

  const usersQuery = useAdminUsers({
    page,
    pageSize: 20,
    search: search || undefined,
    role: roleFilter || undefined,
    status: statusFilter || undefined,
  });
  const roleMutation = useUpdateUserRole();
  const statusMutation = useUpdateUserStatus();

  const total = usersQuery.data?.meta.total ?? 0;
  const limit = usersQuery.data?.meta.limit ?? 20;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="grid gap-6">
      <title>Người dùng · SkyCinema</title>
      <AdminPageHeader title="Người dùng" sampleData={false} />
      <p className="-mt-4 text-sm text-muted-foreground">
        Quản lý vai trò, phân quyền cụm rạp và khóa/mở khóa tài khoản theo thời
        gian thực.
      </p>

      <section className="flex flex-col gap-3 rounded-panel border border-border bg-card p-4 shadow-panel md:flex-row">
        <Input
          placeholder="Tìm theo email hoặc họ tên…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="md:max-w-xs"
        />
        <Select
          value={roleFilter}
          aria-label="Lọc theo vai trò"
          onChange={(e) => {
            setRoleFilter(e.target.value as UserRole | '');
            setPage(1);
          }}
          className="md:w-44"
        >
          <option value="">Tất cả vai trò</option>
          <option value="customer">Khách hàng</option>
          <option value="staff">Nhân viên</option>
          <option value="manager">Quản lý rạp</option>
          <option value="admin">Quản trị viên</option>
        </Select>
        <Select
          value={statusFilter}
          aria-label="Lọc theo trạng thái"
          onChange={(e) => {
            setStatusFilter(e.target.value as UserStatus | '');
            setPage(1);
          }}
          className="md:w-44"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="active">Hoạt động</option>
          <option value="pending_verification">Chờ xác thực</option>
          <option value="locked">Đã khóa</option>
        </Select>
      </section>

      <div className="overflow-x-auto rounded-panel border border-border bg-card shadow-panel">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b border-border bg-secondary text-xs font-semibold text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3">Người dùng</th>
              <th className="px-4 py-3">Vai trò</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3">Cụm rạp</th>
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {usersQuery.isPending ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-muted-foreground"
                >
                  Đang tải danh sách người dùng…
                </td>
              </tr>
            ) : usersQuery.isError ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-destructive"
                >
                  Không thể tải danh sách người dùng.
                </td>
              </tr>
            ) : usersQuery.data.data.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-4 py-8 text-center text-muted-foreground"
                >
                  Không tìm thấy tài khoản phù hợp.
                </td>
              </tr>
            ) : (
              usersQuery.data.data.map((u) => (
                <tr key={u.id} className="hover:bg-secondary/40">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-foreground">
                      {u.fullName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {u.email}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Select
                      aria-label={`Vai trò của ${u.email}`}
                      value={u.role}
                      disabled={roleMutation.isPending}
                      onChange={(e) =>
                        roleMutation.mutate({
                          userId: u.id,
                          payload: {
                            role: e.target.value as UserRole,
                            cinemaIds: u.cinemaIds,
                          },
                        })
                      }
                      className="h-9 w-40"
                    >
                      {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
                        <option key={role} value={role}>
                          {ROLE_LABELS[role]}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      tone={
                        u.status === 'active'
                          ? 'active'
                          : u.status === 'locked'
                            ? 'locked'
                            : 'highlight'
                      }
                    >
                      {STATUS_LABELS[u.status]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-muted-foreground">
                    {u.cinemaIds.length > 0 ? `${u.cinemaIds.length} rạp` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      type="button"
                      variant={u.status === 'locked' ? 'outline' : 'danger'}
                      size="sm"
                      disabled={statusMutation.isPending}
                      onClick={() =>
                        statusMutation.mutate({
                          userId: u.id,
                          payload: {
                            status: u.status === 'locked' ? 'active' : 'locked',
                            lockedReason:
                              u.status === 'locked'
                                ? null
                                : 'Khóa bởi quản trị viên',
                          },
                        })
                      }
                    >
                      {u.status === 'locked' ? 'Mở khóa' : 'Khóa'}
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 ? (
        <Pagination page={page} pageCount={totalPages} onPageChange={setPage} />
      ) : null}
    </div>
  );
}
