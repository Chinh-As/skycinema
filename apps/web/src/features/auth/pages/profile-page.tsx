import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  changePasswordRequestSchema,
  updateProfileRequestSchema,
  type ChangePasswordRequest,
  type UpdateProfileRequest,
} from '@skycinema/contracts';
import { Navigate, useNavigate } from 'react-router-dom';
import { SkyBand } from '../../../components/sky/sky-band';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ApiError } from '../../../lib/api';
import {
  changeAccountPassword,
  logoutAllDevices,
  updateAccountProfile,
} from '../api';
import { useAuth } from '../auth-context';
import { PasswordField } from '../components/password-field';

export function ProfilePage() {
  const { user, accessToken, isAuthenticated, isLoading, updateUser, logout } =
    useAuth();
  const navigate = useNavigate();

  const profileForm = useForm<UpdateProfileRequest>({
    resolver: zodResolver(updateProfileRequestSchema),
    values: {
      fullName: user?.fullName ?? '',
      phone: user?.phone ?? '',
    },
  });

  const passwordForm = useForm<ChangePasswordRequest>({
    resolver: zodResolver(changePasswordRequestSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  const profileMutation = useMutation({
    mutationFn: (values: UpdateProfileRequest) =>
      updateAccountProfile(
        {
          fullName: values.fullName,
          phone:
            values.phone && values.phone.trim() ? values.phone.trim() : null,
        },
        accessToken ?? undefined,
      ),
    onSuccess: (res) => {
      updateUser(res.data.user);
    },
  });

  const passwordMutation = useMutation({
    mutationFn: (values: ChangePasswordRequest) =>
      changeAccountPassword(values, accessToken ?? undefined),
    onSuccess: () => {
      passwordForm.reset();
    },
  });

  const logoutAllMutation = useMutation({
    mutationFn: () => logoutAllDevices(accessToken ?? undefined),
    onSuccess: () => {
      logout();
      navigate('/login', { replace: true });
    },
  });

  if (isLoading) {
    return (
      <div
        role="status"
        className="flex min-h-[40vh] items-center justify-center p-8 text-sm text-muted-foreground"
      >
        Đang tải hồ sơ cá nhân...
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login?redirect=%2Fprofile" replace />;
  }

  return (
    <div className="space-y-8 pb-16">
      <SkyBand title="Hồ sơ tài khoản" className="py-10">
        <p className="mt-2 text-sm text-white/85">
          Cập nhật thông tin cá nhân, mật khẩu và quản lý phiên đăng nhập trên
          các thiết bị.
        </p>
      </SkyBand>

      <div className="page-container grid gap-6 lg:grid-cols-2">
        <section className="rounded-card border border-border bg-card p-6 shadow-card">
          <h2 className="font-display text-2xl font-semibold text-foreground">
            Thông tin cá nhân
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{user.email}</p>
          <form
            onSubmit={(e) =>
              void profileForm.handleSubmit((v) => profileMutation.mutate(v))(e)
            }
            noValidate
            className="mt-5 space-y-4"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="profile-fullname"
                className="text-sm font-medium text-foreground"
              >
                Họ và tên
              </label>
              <Input
                id="profile-fullname"
                {...profileForm.register('fullName')}
              />
              {profileForm.formState.errors.fullName ? (
                <p className="text-xs text-destructive">
                  {profileForm.formState.errors.fullName.message}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="profile-phone"
                className="text-sm font-medium text-foreground"
              >
                Số điện thoại
              </label>
              <Input
                id="profile-phone"
                placeholder="0901234567"
                {...profileForm.register('phone')}
              />
              {profileForm.formState.errors.phone ? (
                <p className="text-xs text-destructive">
                  {profileForm.formState.errors.phone.message}
                </p>
              ) : null}
            </div>
            {profileMutation.isSuccess ? (
              <p role="status" className="text-sm text-success">
                Đã cập nhật thông tin hồ sơ.
              </p>
            ) : null}
            {profileMutation.isError ? (
              <p role="alert" className="text-sm text-destructive">
                {profileMutation.error instanceof ApiError
                  ? profileMutation.error.message
                  : 'Không thể cập nhật hồ sơ.'}
              </p>
            ) : null}
            <Button type="submit" disabled={profileMutation.isPending}>
              {profileMutation.isPending ? 'Đang lưu...' : 'Lưu thay đổi'}
            </Button>
          </form>
        </section>

        <div className="space-y-6">
          <section className="rounded-card border border-border bg-card p-6 shadow-card">
            <h2 className="font-display text-2xl font-semibold text-foreground">
              Đổi mật khẩu
            </h2>
            <form
              onSubmit={(e) =>
                void passwordForm.handleSubmit((v) =>
                  passwordMutation.mutate(v),
                )(e)
              }
              noValidate
              className="mt-5 space-y-4"
            >
              <PasswordField
                id="profile-current-password"
                label="Mật khẩu hiện tại"
                autoComplete="current-password"
                error={passwordForm.formState.errors.currentPassword?.message}
                registration={passwordForm.register('currentPassword')}
              />
              <PasswordField
                id="profile-new-password"
                label="Mật khẩu mới"
                autoComplete="new-password"
                error={passwordForm.formState.errors.newPassword?.message}
                registration={passwordForm.register('newPassword')}
              />
              {passwordMutation.isSuccess ? (
                <p role="status" className="text-sm text-success">
                  Đã đổi mật khẩu và thu hồi các phiên đăng nhập khác.
                </p>
              ) : null}
              {passwordMutation.isError ? (
                <p role="alert" className="text-sm text-destructive">
                  {passwordMutation.error instanceof ApiError
                    ? passwordMutation.error.message
                    : 'Không thể đổi mật khẩu.'}
                </p>
              ) : null}
              <Button type="submit" disabled={passwordMutation.isPending}>
                {passwordMutation.isPending
                  ? 'Đang đổi mật khẩu...'
                  : 'Cập nhật mật khẩu'}
              </Button>
            </form>
          </section>

          <section className="rounded-card border border-border bg-card p-6 shadow-card">
            <h2 className="font-display text-2xl font-semibold text-foreground">
              Bảo mật phiên đăng nhập
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Đăng xuất khỏi tất cả trình duyệt và thiết bị đã đăng nhập bằng
              tài khoản này.
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-4"
              disabled={logoutAllMutation.isPending}
              onClick={() => logoutAllMutation.mutate()}
            >
              {logoutAllMutation.isPending
                ? 'Đang đăng xuất...'
                : 'Đăng xuất mọi thiết bị'}
            </Button>
          </section>
        </div>
      </div>
    </div>
  );
}

export default ProfilePage;
