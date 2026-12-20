import { Link, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { passwordSchema } from '@skycinema/contracts';
import { Button } from '../../../components/ui/button';
import { ApiError } from '../../../lib/api';
import { resetPasswordAccount } from '../api';
import { AuthCard } from '../components/auth-card';
import { PasswordField } from '../components/password-field';

const resetFormSchema = z
  .object({
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Mật khẩu xác nhận không khớp',
  });

type ResetFormValues = z.infer<typeof resetFormSchema>;

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetFormValues>({
    resolver: zodResolver(resetFormSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: ResetFormValues) =>
      resetPasswordAccount({ token, newPassword: values.newPassword }),
  });

  return (
    <AuthCard
      title="Đặt lại mật khẩu"
      description="Tạo mật khẩu mới để bảo vệ tài khoản SkyCinema của bạn."
      footer={
        <Link
          to="/login"
          className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
        >
          Quay lại đăng nhập
        </Link>
      }
    >
      {!token ? (
        <div
          role="alert"
          className="space-y-3 rounded-control border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <p>Liên kết đặt lại mật khẩu thiếu mã xác thực hoặc không hợp lệ.</p>
          <Link
            to="/forgot-password"
            className="inline-block font-semibold underline"
          >
            Yêu cầu liên kết mới
          </Link>
        </div>
      ) : mutation.isSuccess ? (
        <div className="space-y-4">
          <div
            role="status"
            className="rounded-control border border-success/40 bg-success/10 px-4 py-3 text-sm text-foreground"
          >
            Mật khẩu đã được đặt lại thành công. Toàn bộ phiên đăng nhập cũ đã
            được thu hồi.
          </div>
          <Button asChild className="w-full">
            <Link to="/login">Đăng nhập bằng mật khẩu mới</Link>
          </Button>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleSubmit((v) => mutation.mutate(v))(e)}
          noValidate
          className="space-y-4"
        >
          <PasswordField
            id="reset-new-password"
            label="Mật khẩu mới"
            autoComplete="new-password"
            error={errors.newPassword?.message}
            registration={register('newPassword')}
          />
          <PasswordField
            id="reset-confirm-password"
            label="Xác nhận mật khẩu mới"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            registration={register('confirmPassword')}
          />

          {mutation.isError ? (
            <div
              role="alert"
              className="rounded-control border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {mutation.error instanceof ApiError
                ? mutation.error.message
                : 'Không thể đặt lại mật khẩu. Vui lòng thử lại.'}
            </div>
          ) : null}

          <Button
            type="submit"
            className="w-full"
            disabled={mutation.isPending}
          >
            {mutation.isPending ? 'Đang cập nhật...' : 'Xác nhận đặt lại'}
          </Button>
        </form>
      )}
    </AuthCard>
  );
}

export default ResetPasswordPage;
