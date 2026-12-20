import { useEffect, useState } from 'react';
import {
  USER_ROLES,
  adminCreateUserRequestSchema,
  adminUpdateUserRequestSchema,
  adminUpdateUserStatusRequestSchema,
  type AdminCreateUserRequest,
  type AdminUpdateUserRequest,
  type AdminUpdateUserStatusRequest,
  type AuthUser,
  type UserRole,
} from '@skycinema/contracts';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { Input } from '../../../components/ui/input';
import { Select } from '../../../components/ui/select';
import { PasswordField } from './password-field';
import { ROLE_LABELS } from '../labels';

export type CinemaOption = {
  id: string;
  name: string;
};

type UserFormDialogProps = {
  open: boolean;
  onClose: () => void;
  editingUser: AuthUser | null;
  actor: AuthUser;
  cinemaOptions: CinemaOption[];
  isSubmitting: boolean;
  serverError: string | null;
  onCreate: (payload: AdminCreateUserRequest) => void;
  onUpdate: (userId: string, payload: AdminUpdateUserRequest) => void;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function UserFormDialog({
  open,
  onClose,
  editingUser,
  actor,
  cinemaOptions,
  isSubmitting,
  serverError,
  onCreate,
  onUpdate,
}: UserFormDialogProps) {
  const isEditing = Boolean(editingUser);
  const isManager = actor.role === 'manager';
  const isSelf = editingUser?.id === actor.id;

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(isManager ? 'staff' : 'staff');
  const [cinemaIds, setCinemaIds] = useState<string[]>([]);
  const [customCinemaId, setCustomCinemaId] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setValidationError(null);
    setCustomCinemaId('');
    if (editingUser) {
      setEmail(editingUser.email);
      setFullName(editingUser.fullName);
      setPhone(editingUser.phone ?? '');
      setPassword('');
      setRole(editingUser.role);
      setCinemaIds([...editingUser.cinemaIds]);
    } else {
      setEmail('');
      setFullName('');
      setPhone('');
      setPassword('');
      setRole(isManager ? 'staff' : 'staff');
      setCinemaIds(
        isManager && actor.cinemaIds.length === 1 ? [actor.cinemaIds[0]] : [],
      );
    }
  }, [open, editingUser, isManager, actor.cinemaIds]);

  const roleNeedsCinemas = role === 'staff' || role === 'manager';
  const availableRoles: UserRole[] = isManager ? ['staff'] : [...USER_ROLES];

  const availableCinemas = isManager
    ? cinemaOptions.filter((option) => actor.cinemaIds.includes(option.id))
    : cinemaOptions;

  const toggleCinema = (cinemaId: string) => {
    setCinemaIds((prev) =>
      prev.includes(cinemaId)
        ? prev.filter((id) => id !== cinemaId)
        : [...prev, cinemaId],
    );
  };

  const handleAddCustomCinema = () => {
    const trimmed = customCinemaId.trim();
    if (!UUID_REGEX.test(trimmed)) {
      setValidationError('Mã cụm rạp phải là UUID hợp lệ');
      return;
    }
    setValidationError(null);
    if (!cinemaIds.includes(trimmed)) {
      setCinemaIds((prev) => [...prev, trimmed]);
    }
    setCustomCinemaId('');
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setValidationError(null);
    const trimmedPhone = phone.trim();
    const normalizedPhone = trimmedPhone ? trimmedPhone : null;
    const assignedCinemas = roleNeedsCinemas ? cinemaIds : [];

    if (isEditing && editingUser) {
      const candidate: AdminUpdateUserRequest = {
        fullName: fullName.trim(),
        phone: normalizedPhone,
        ...(isSelf || isManager ? {} : { role }),
        cinemaIds: assignedCinemas,
      };
      const parsed = adminUpdateUserRequestSchema.safeParse(candidate);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        setValidationError(firstIssue?.message ?? 'Dữ liệu không hợp lệ');
        return;
      }
      onUpdate(editingUser.id, parsed.data);
      return;
    }

    const candidate = {
      email: email.trim(),
      fullName: fullName.trim(),
      phone: normalizedPhone,
      password,
      role,
      cinemaIds: assignedCinemas,
    };
    const parsed = adminCreateUserRequestSchema.safeParse(candidate);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      setValidationError(firstIssue?.message ?? 'Dữ liệu không hợp lệ');
      return;
    }
    onCreate(parsed.data);
  };

  const displayError = validationError ?? serverError;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? 'Cập nhật tài khoản' : 'Thêm tài khoản mới'}
      description={
        isEditing
          ? 'Chỉnh sửa thông tin, vai trò hoặc cụm rạp được phân công.'
          : 'Tạo tài khoản nhân sự hoặc khách hàng được kích hoạt sẵn.'
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-2">
          <label
            htmlFor="admin-user-email"
            className="block text-sm font-semibold text-foreground"
          >
            Email
          </label>
          <Input
            id="admin-user-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={isEditing}
            placeholder="nhanvien@skycinema.demo"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="admin-user-fullname"
            className="block text-sm font-semibold text-foreground"
          >
            Họ và tên
          </label>
          <Input
            id="admin-user-fullname"
            type="text"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Nguyễn Văn B"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label
              htmlFor="admin-user-phone"
              className="block text-sm font-semibold text-foreground"
            >
              Số điện thoại
            </label>
            <Input
              id="admin-user-phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="0901234567"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="admin-user-role"
              className="block text-sm font-semibold text-foreground"
            >
              Vai trò
            </label>
            <Select
              id="admin-user-role"
              value={role}
              disabled={isManager || isSelf}
              onChange={(event) => setRole(event.target.value as UserRole)}
            >
              {availableRoles.map((roleOption) => (
                <option key={roleOption} value={roleOption}>
                  {ROLE_LABELS[roleOption]}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {!isEditing ? (
          <PasswordField
            id="admin-user-password"
            label="Mật khẩu khởi tạo"
            autoComplete="new-password"
            placeholder="Tối thiểu 8 ký tự, chữ hoa, thường và số"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        ) : null}

        {roleNeedsCinemas ? (
          <div className="space-y-2 rounded-control border border-border bg-muted/40 p-3">
            <p className="text-sm font-semibold text-foreground">
              Cụm rạp được phân công
            </p>
            {availableCinemas.length > 0 ? (
              <div className="space-y-2">
                {availableCinemas.map((cinema) => (
                  <label
                    key={cinema.id}
                    className="flex cursor-pointer items-center gap-2 text-sm text-foreground"
                  >
                    <input
                      type="checkbox"
                      checked={cinemaIds.includes(cinema.id)}
                      onChange={() => toggleCinema(cinema.id)}
                      className="size-4 accent-primary"
                    />
                    <span>{cinema.name}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Chưa tải được danh sách cụm rạp từ hệ thống.
              </p>
            )}

            {!isManager ? (
              <div className="flex gap-2 pt-1">
                <Input
                  aria-label="Thêm UUID cụm rạp"
                  value={customCinemaId}
                  onChange={(event) => setCustomCinemaId(event.target.value)}
                  placeholder="Thêm UUID cụm rạp khác"
                  className="text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleAddCustomCinema}
                >
                  Thêm rạp
                </Button>
              </div>
            ) : null}

            {cinemaIds.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Đã chọn {cinemaIds.length} cụm rạp
              </p>
            ) : null}
          </div>
        ) : null}

        {displayError ? (
          <div
            role="alert"
            className="rounded-control border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive"
          >
            {displayError}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {isSubmitting
              ? 'Đang lưu…'
              : isEditing
                ? 'Lưu thay đổi'
                : 'Tạo tài khoản'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

type UserStatusDialogProps = {
  open: boolean;
  onClose: () => void;
  targetUser: AuthUser | null;
  isSubmitting: boolean;
  serverError: string | null;
  onConfirm: (userId: string, payload: AdminUpdateUserStatusRequest) => void;
};

export function UserStatusDialog({
  open,
  onClose,
  targetUser,
  isSubmitting,
  serverError,
  onConfirm,
}: UserStatusDialogProps) {
  const [lockedReason, setLockedReason] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const willLock = targetUser?.status !== 'locked';

  useEffect(() => {
    if (open) {
      setLockedReason('');
      setValidationError(null);
    }
  }, [open, targetUser]);

  if (!targetUser) {
    return null;
  }

  const handleConfirm = (event: React.FormEvent) => {
    event.preventDefault();
    setValidationError(null);
    const trimmedReason = lockedReason.trim();
    const parsed = adminUpdateUserStatusRequestSchema.safeParse({
      status: willLock ? 'locked' : 'active',
      lockedReason: willLock ? trimmedReason || null : null,
    });
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ?? 'Lý do khóa không hợp lệ',
      );
      return;
    }
    onConfirm(targetUser.id, parsed.data);
  };

  const displayError = validationError ?? serverError;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={willLock ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
      description={
        willLock
          ? `Bạn có chắc muốn khóa tài khoản ${targetUser.email}? Toàn bộ phiên đăng nhập hiện tại của tài khoản này sẽ bị thu hồi ngay lập tức.`
          : `Mở khóa để khôi phục quyền đăng nhập cho tài khoản ${targetUser.email}.`
      }
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        {willLock ? (
          <div className="space-y-2">
            <label
              htmlFor="admin-lock-reason"
              className="block text-sm font-semibold text-foreground"
            >
              Lý do khóa (tùy chọn)
            </label>
            <Input
              id="admin-lock-reason"
              type="text"
              value={lockedReason}
              onChange={(event) => setLockedReason(event.target.value)}
              placeholder="Ví dụ: Vi phạm quy định đặt vé"
            />
          </div>
        ) : null}

        {displayError ? (
          <div
            role="alert"
            className="rounded-control border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive"
          >
            {displayError}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button
            type="submit"
            variant={willLock ? 'danger' : 'default'}
            loading={isSubmitting}
          >
            {isSubmitting
              ? 'Đang xử lý…'
              : willLock
                ? 'Xác nhận khóa'
                : 'Xác nhận mở khóa'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
