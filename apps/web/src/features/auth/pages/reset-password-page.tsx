import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  resetPasswordFormSchema,
  type ResetPasswordFormValues,
} from '@skycinema/contracts';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ApiError } from '../../../lib/api';
import { resetPassword } from '../api';
import { AuthCard } from '../components/auth-card';
import { PasswordField } from '../components/password-field';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const urlToken = searchParams.get('token')?.trim() ?? '';
  const hasValidUrlToken = urlToken.length >= 16;
  const [showManualToken, setShowManualToken] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: {
      token: urlToken,
      newPassword: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    setValue('token', urlToken);
  }, [urlToken, setValue]);

  const resetMutation = useMutation({
    mutationFn: resetPassword,
    onSuccess: (response) => {
      navigate('/login', {
        replace: true,
        state: { notice: response.data.message },
      });
    },
  });

  const onSubmit = (values: ResetPasswordFormValues) => {
    resetMutation.mutate({
      token: values.token,
      newPassword: values.newPassword,
    });
  };

  const serverError =
    resetMutation.error instanceof ApiError
      ? resetMutation.error.message
      : resetMutation.isError
        ? 'Không thể đặt lại mật khẩu lúc này. Vui lòng thử lại.'
        : null;

  return (
    <AuthCard
      title="Đặt lại mật khẩu"
      description="Tạo mật khẩu mới cho tài khoản SkyCinema của bạn. Sau khi lưu, các phiên đăng nhập cũ sẽ được thu hồi để đảm bảo an toàn."
      footer={
        <>
          Cần liên kết mới?{' '}
          <Link
            to="/forgot-password"
            className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
          >
            Yêu cầu đặt lại mật khẩu
          </Link>
        </>
      }
    >
      {!hasValidUrlToken && !showManualToken ? (
        <div className="space-y-4">
          <div
            role="alert"
            className="rounded-control border border-destructive/30 bg-destructive-soft p-4 text-sm font-medium text-destructive"
          >
            Liên kết đặt lại mật khẩu thiếu mã xác thực hoặc không hợp lệ. Vui
            lòng mở trực tiếp đường dẫn trong email hoặc gửi lại yêu cầu mới.
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild className="flex-1">
              <Link to="/forgot-password">Yêu cầu liên kết mới</Link>
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowManualToken(true)}
            >
              Nhập mã thủ công
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(event) => void handleSubmit(onSubmit)(event)}
          noValidate
          className="space-y-4"
        >
          {showManualToken || !hasValidUrlToken ? (
            <div className="space-y-2">
              <label
                htmlFor="reset-token"
                className="block text-sm font-semibold text-foreground"
              >
                Mã đặt lại mật khẩu
              </label>
              <Input
                id="reset-token"
                type="text"
                placeholder="Dán mã từ email đặt lại mật khẩu"
                aria-invalid={Boolean(errors.token)}
                aria-describedby={
                  errors.token ? 'reset-token-error' : undefined
                }
                {...register('token')}
              />
              {errors.token ? (
                <p
                  id="reset-token-error"
                  role="alert"
                  className="text-sm font-medium text-destructive"
                >
                  {errors.token.message}
                </p>
              ) : null}
            </div>
          ) : (
            <input type="hidden" {...register('token')} />
          )}

          <PasswordField
            id="reset-new-password"
            label="Mật khẩu mới"
            autoComplete="new-password"
            placeholder="Nhập mật khẩu mới"
            hint="Tối thiểu 8 ký tự, tối đa 72 byte (UTF-8), gồm chữ hoa, chữ thường và chữ số."
            error={errors.newPassword?.message}
            registration={register('newPassword')}
          />

          <PasswordField
            id="reset-confirm-password"
            label="Xác nhận mật khẩu mới"
            autoComplete="new-password"
            placeholder="Nhập lại mật khẩu mới"
            error={errors.confirmPassword?.message}
            registration={register('confirmPassword')}
          />

          {serverError ? (
            <div
              role="alert"
              className="space-y-2 rounded-control border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive"
            >
              <p>{serverError}</p>
              <Link
                to="/forgot-password"
                className="inline-block font-semibold text-accent-foreground underline underline-offset-4"
              >
                Gửi lại yêu cầu đặt lại mật khẩu
              </Link>
            </div>
          ) : null}

          <Button
            type="submit"
            className="w-full"
            loading={resetMutation.isPending}
          >
            {resetMutation.isPending
              ? 'Đang lưu mật khẩu…'
              : 'Lưu mật khẩu mới'}
          </Button>
        </form>
      )}
    </AuthCard>
  );
}

export default ResetPasswordPage;
