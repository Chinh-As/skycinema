import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  loginRequestSchema,
  sanitizeReturnTo,
  type LoginRequest,
} from '@skycinema/contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthCard } from '../components/auth-card';
import { PasswordField } from '../components/password-field';

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const safeReturnTo = sanitizeReturnTo(searchParams.get('returnTo'));
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = (values: LoginRequest) => {
    setPreviewNotice(
      `Dữ liệu biểu mẫu hợp lệ cho ${values.email}. Ở Milestone 2, sau khi xác thực Core API thành công hệ thống sẽ điều hướng về "${safeReturnTo}".`,
    );
  };

  return (
    <AuthCard
      title="Đăng nhập"
      description="Đăng nhập tài khoản SkyCinema để quản lý đặt chỗ, vé QR và ưu đãi thành viên."
      footer={
        <>
          Chưa có tài khoản?{' '}
          <Link
            to="/register"
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            Đăng ký ngay
          </Link>
        </>
      }
    >
      <form
        onSubmit={(event) => void handleSubmit(onSubmit)(event)}
        noValidate
        className="space-y-4"
      >
        <div className="space-y-2">
          <label
            htmlFor="login-email"
            className="block text-sm font-semibold text-foreground"
          >
            Email
          </label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="ten@example.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'login-email-error' : undefined}
            {...register('email')}
          />
          {errors.email ? (
            <div
              id="login-email-error"
              role="alert"
              className="text-sm font-medium text-red-700"
            >
              {errors.email.message}
            </div>
          ) : null}
        </div>

        <PasswordField
          id="login-password"
          label="Mật khẩu"
          autoComplete="current-password"
          placeholder="Nhập mật khẩu"
          error={errors.password?.message}
          registration={register('password')}
        />

        <div className="flex items-center justify-end">
          <Link
            to="/forgot-password"
            className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            Quên mật khẩu?
          </Link>
        </div>

        {previewNotice ? (
          <div
            role="status"
            className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900"
          >
            {previewNotice}
          </div>
        ) : null}

        <div className="space-y-3 pt-1">
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Đang xử lý…' : 'Đăng nhập'}
          </Button>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled
            aria-describedby="google-login-note"
          >
            Đăng nhập với Google (Sắp ra mắt)
          </Button>
          <div
            id="google-login-note"
            className="text-center text-xs text-slate-600"
          >
            Tính năng mở rộng Google Login sẽ được tích hợp ở Tuần 4.
          </div>
        </div>
      </form>
    </AuthCard>
  );
}

export default LoginPage;
