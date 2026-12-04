import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  registerFormSchema,
  type RegisterFormValues,
} from '@skycinema/contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthCard } from '../components/auth-card';
import { PasswordField } from '../components/password-field';

export function RegisterPage() {
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = (values: RegisterFormValues) => {
    setPreviewNotice(
      `Dữ liệu đăng ký hợp lệ cho ${values.fullName} (${values.email}). Ở Milestone 2, hệ thống sẽ tạo tài khoản, gửi email xác thực và chuyển sang /verify-email.`,
    );
  };

  return (
    <AuthCard
      title="Đăng ký tài khoản"
      description="Tạo tài khoản thành viên SkyCinema. Khách vãng lai vẫn có thể đặt vé mà không bắt buộc đăng nhập."
      footer={
        <>
          Đã có tài khoản?{' '}
          <Link
            to="/login"
            className="font-semibold text-primary underline-offset-4 hover:underline"
          >
            Đăng nhập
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
            htmlFor="register-full-name"
            className="block text-sm font-semibold text-foreground"
          >
            Họ và tên
          </label>
          <Input
            id="register-full-name"
            type="text"
            autoComplete="name"
            placeholder="Nguyễn Văn A"
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={
              errors.fullName ? 'register-full-name-error' : undefined
            }
            {...register('fullName')}
          />
          {errors.fullName ? (
            <div
              id="register-full-name-error"
              role="alert"
              className="text-sm font-medium text-red-700"
            >
              {errors.fullName.message}
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="register-email"
            className="block text-sm font-semibold text-foreground"
          >
            Email
          </label>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            placeholder="ten@example.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'register-email-error' : undefined}
            {...register('email')}
          />
          {errors.email ? (
            <div
              id="register-email-error"
              role="alert"
              className="text-sm font-medium text-red-700"
            >
              {errors.email.message}
            </div>
          ) : null}
        </div>

        <PasswordField
          id="register-password"
          label="Mật khẩu"
          autoComplete="new-password"
          placeholder="Nhập mật khẩu mới"
          hint="Tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và chữ số."
          error={errors.password?.message}
          registration={register('password')}
        />

        <PasswordField
          id="register-confirm-password"
          label="Xác nhận mật khẩu"
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu"
          error={errors.confirmPassword?.message}
          registration={register('confirmPassword')}
        />

        {previewNotice ? (
          <div
            role="status"
            className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900"
          >
            {previewNotice}
          </div>
        ) : null}

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
        </Button>
      </form>
    </AuthCard>
  );
}

export default RegisterPage;
