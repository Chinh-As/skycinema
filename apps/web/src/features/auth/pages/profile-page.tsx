import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  authMeResponseSchema,
  changePasswordRequestSchema,
  fullNameSchema,
  messageResponseSchema,
  phoneSchema,
} from '@skycinema/contracts';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { useToast } from '../../../components/ui/toast-context';
import { ApiError } from '../../../lib/api';
import { getUserInitials, useAuth } from '../auth-context';
import { PasswordField } from '../components/password-field';
import { RequireAuth } from '../components/route-guards';
import {
  DEMO_CINEMA_NAMES,
  ROLE_LABELS,
  STATUS_BADGE_TONES,
  STATUS_LABELS,
} from '../labels';

const profileFormSchema = z.object({
  fullName: fullNameSchema,
  phone: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || phoneSchema.safeParse(value).success,
      'Số điện thoại Việt Nam không hợp lệ (ví dụ: 0901234567 hoặc +84901234567)',
    ),
});
type ProfileFormValues = z.infer<typeof profileFormSchema>;

const changePasswordFormSchema = changePasswordRequestSchema
  .extend({
    confirmNewPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ['confirmNewPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });
type ChangePasswordFormValues = z.infer<typeof changePasswordFormSchema>;

function ProfileContent() {
  const { user, authenticatedRequest, updateUser, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const currentUser = user!;
  const isAdminStaff = currentUser.role !== 'customer';

  const profileForm = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    values: {
      fullName: currentUser.fullName,
      phone: currentUser.phone ?? '',
    },
  });

  const passwordForm = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: '',
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: async (values: ProfileFormValues) => {
      const normalizedPhone = values.phone.trim();
      const raw = await authenticatedRequest('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: values.fullName.trim(),
          phone: normalizedPhone ? normalizedPhone : null,
        }),
      });
      return authMeResponseSchema.parse(raw);
    },
    onSuccess: (response) => {
      updateUser(response.data);
      toast({
        variant: 'success',
        title: 'Đã cập nhật hồ sơ cá nhân',
      });
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: async (values: ChangePasswordFormValues) => {
      const raw = await authenticatedRequest('/users/me/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: values.currentPassword,
          newPassword: values.newPassword,
        }),
      });
      return messageResponseSchema.parse(raw);
    },
    onSuccess: async (response) => {
      toast({
        variant: 'success',
        title: 'Đổi mật khẩu thành công',
        description: response.data.message,
      });
      await logout();
      navigate('/login', {
        replace: true,
        state: {
          registeredEmail: currentUser.email,
          notice: response.data.message,
        },
      });
    },
  });

  const profileServerError =
    updateProfileMutation.error instanceof ApiError
      ? updateProfileMutation.error.message
      : updateProfileMutation.isError
        ? 'Không thể cập nhật hồ sơ lúc này.'
        : null;

  const passwordServerError =
    changePasswordMutation.error instanceof ApiError
      ? changePasswordMutation.error.message
      : changePasswordMutation.isError
        ? 'Không thể đổi mật khẩu lúc này.'
        : null;

  return (
    <section className="mx-auto max-w-4xl space-y-6 px-4 py-8 md:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-border bg-card p-6 shadow-card">
        <div className="flex items-center gap-4">
          <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground">
            {getUserInitials(currentUser.fullName)}
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl leading-tight text-foreground md:text-3xl">
              {currentUser.fullName}
            </h1>
            <p className="text-sm text-muted-foreground">{currentUser.email}</p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <Badge tone="highlight">{ROLE_LABELS[currentUser.role]}</Badge>
              <Badge tone={STATUS_BADGE_TONES[currentUser.status]}>
                {STATUS_LABELS[currentUser.status]}
              </Badge>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button asChild variant="secondary">
            <Link to="/bookings">Vé của tôi</Link>
          </Button>
          {isAdminStaff ? (
            <Button asChild>
              <Link to="/admin">Trang quản trị</Link>
            </Button>
          ) : null}
        </div>
      </div>

      {currentUser.cinemaIds.length > 0 ? (
        <div className="rounded-panel border border-border bg-card px-6 py-4 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">
            Cụm rạp phụ trách:{' '}
          </span>
          {currentUser.cinemaIds
            .map((id) => DEMO_CINEMA_NAMES[id] ?? id)
            .join(', ')}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-panel border border-border bg-card p-6 shadow-card">
          <h2 className="font-display text-xl text-foreground">
            Thông tin cá nhân
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Cập nhật họ tên và số điện thoại liên hệ cho các đơn đặt vé.
          </p>

          <form
            onSubmit={(event) =>
              void profileForm.handleSubmit((values) =>
                updateProfileMutation.mutate(values),
              )(event)
            }
            noValidate
            className="mt-5 space-y-4"
          >
            <div className="space-y-2">
              <label
                htmlFor="profile-email"
                className="block text-sm font-semibold text-foreground"
              >
                Email
              </label>
              <Input
                id="profile-email"
                type="email"
                value={currentUser.email}
                disabled
                readOnly
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="profile-full-name"
                className="block text-sm font-semibold text-foreground"
              >
                Họ và tên
              </label>
              <Input
                id="profile-full-name"
                type="text"
                autoComplete="name"
                aria-invalid={Boolean(profileForm.formState.errors.fullName)}
                aria-describedby={
                  profileForm.formState.errors.fullName
                    ? 'profile-full-name-error'
                    : undefined
                }
                {...profileForm.register('fullName')}
              />
              {profileForm.formState.errors.fullName ? (
                <p
                  id="profile-full-name-error"
                  role="alert"
                  className="text-sm font-medium text-destructive"
                >
                  {profileForm.formState.errors.fullName.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="profile-phone"
                className="block text-sm font-semibold text-foreground"
              >
                Số điện thoại
              </label>
              <Input
                id="profile-phone"
                type="tel"
                autoComplete="tel"
                placeholder="0901234567"
                aria-invalid={Boolean(profileForm.formState.errors.phone)}
                aria-describedby={
                  profileForm.formState.errors.phone
                    ? 'profile-phone-error'
                    : undefined
                }
                {...profileForm.register('phone')}
              />
              {profileForm.formState.errors.phone ? (
                <p
                  id="profile-phone-error"
                  role="alert"
                  className="text-sm font-medium text-destructive"
                >
                  {profileForm.formState.errors.phone.message}
                </p>
              ) : null}
            </div>

            {profileServerError ? (
              <div
                role="alert"
                className="rounded-control border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive"
              >
                {profileServerError}
              </div>
            ) : null}

            <Button
              type="submit"
              className="w-full"
              loading={updateProfileMutation.isPending}
            >
              {updateProfileMutation.isPending ? 'Đang lưu…' : 'Lưu thông tin'}
            </Button>
          </form>
        </div>

        <div className="rounded-panel border border-border bg-card p-6 shadow-card">
          <h2 className="font-display text-xl text-foreground">Đổi mật khẩu</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Sau khi đổi mật khẩu, tất cả phiên đăng nhập hiện tại sẽ bị thu hồi.
          </p>

          <form
            onSubmit={(event) =>
              void passwordForm.handleSubmit((values) =>
                changePasswordMutation.mutate(values),
              )(event)
            }
            noValidate
            className="mt-5 space-y-4"
          >
            <PasswordField
              id="profile-current-password"
              label="Mật khẩu hiện tại"
              autoComplete="current-password"
              placeholder="Nhập mật khẩu hiện tại"
              error={passwordForm.formState.errors.currentPassword?.message}
              registration={passwordForm.register('currentPassword')}
            />

            <PasswordField
              id="profile-new-password"
              label="Mật khẩu mới"
              autoComplete="new-password"
              placeholder="Nhập mật khẩu mới"
              hint="Tối thiểu 8 ký tự, tối đa 72 byte (UTF-8), gồm chữ hoa, chữ thường và chữ số."
              error={passwordForm.formState.errors.newPassword?.message}
              registration={passwordForm.register('newPassword')}
            />

            <PasswordField
              id="profile-confirm-new-password"
              label="Xác nhận mật khẩu mới"
              autoComplete="new-password"
              placeholder="Nhập lại mật khẩu mới"
              error={passwordForm.formState.errors.confirmNewPassword?.message}
              registration={passwordForm.register('confirmNewPassword')}
            />

            {passwordServerError ? (
              <div
                role="alert"
                className="rounded-control border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive"
              >
                {passwordServerError}
              </div>
            ) : null}

            <Button
              type="submit"
              className="w-full"
              loading={changePasswordMutation.isPending}
            >
              {changePasswordMutation.isPending
                ? 'Đang đổi mật khẩu…'
                : 'Đổi mật khẩu'}
            </Button>
          </form>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-border bg-card p-6 shadow-card">
        <div className="space-y-1">
          <h2 className="font-display text-lg text-foreground">
            Liên kết tài khoản Google
          </h2>
          <p className="text-sm text-muted-foreground">
            Cho phép đăng nhập nhanh bằng Google sau khi xác minh email tài
            khoản. Tính năng mở rộng sẽ được hoàn thiện ở Tuần 4.
          </p>
        </div>
        <Button type="button" variant="outline" disabled>
          Liên kết Google (Sắp ra mắt)
        </Button>
      </div>
    </section>
  );
}

export function ProfilePage() {
  return (
    <RequireAuth>
      <ProfileContent />
    </RequireAuth>
  );
}

export default ProfilePage;
