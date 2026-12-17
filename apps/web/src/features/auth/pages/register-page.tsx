import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  registerFormSchema,
  type RegisterFormValues,
} from '@skycinema/contracts';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ApiError } from '../../../lib/api';
import { registerAccount } from '../api';
import { AuthCard } from '../components/auth-card';
import { PasswordField } from '../components/password-field';

export function RegisterPage() {
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const registerMutation = useMutation({
    mutationFn: registerAccount,
    onSuccess: (response) => {
      navigate('/verify-email', {
        replace: true,
        state: {
          email: response.data.email,
        },
      });
    },
  });

  const onSubmit = (values: RegisterFormValues) => {
    registerMutation.mutate({
      fullName: values.fullName,
      email: values.email,
      password: values.password,
    });
  };

  const serverError =
    registerMutation.error instanceof ApiError
      ? registerMutation.error.message
      : registerMutation.isError
        ? 'Không thể tạo tài khoản lúc này. Vui lòng thử lại.'
        : null;
  const isUncertainEmailError =
    registerMutation.error instanceof ApiError &&
    registerMutation.error.code === 'EMAIL_DELIVERY_UNCERTAIN';

  return (
    <AuthCard
      title="Đăng ký tài khoản"
      description="Tạo tài khoản thành viên SkyCinema. Khách vãng lai vẫn có thể đặt vé mà không bắt buộc đăng nhập."
      footer={
        <>
          Đã có tài khoản?{' '}
          <Link
            to="/login"
            className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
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
            <p
              id="register-full-name-error"
              role="alert"
              className="text-sm font-medium text-destructive"
            >
              {errors.fullName.message}
            </p>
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
            <p
              id="register-email-error"
              role="alert"
              className="text-sm font-medium text-destructive"
            >
              {errors.email.message}
            </p>
          ) : null}
        </div>

        <PasswordField
          id="register-password"
          label="Mật khẩu"
          autoComplete="new-password"
          placeholder="Nhập mật khẩu mới"
          hint="Tối thiểu 8 ký tự, tối đa 72 byte (UTF-8), gồm chữ hoa, chữ thường và chữ số."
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

        {serverError ? (
          <div
            role="alert"
            className="space-y-2 rounded-control border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive"
          >
            <p>{serverError}</p>
            {isUncertainEmailError ? (
              <Link
                to="/verify-email"
                state={{ email: getValues('email').trim() }}
                className="inline-block font-semibold text-accent-foreground underline underline-offset-4"
              >
                Gửi lại email xác thực
              </Link>
            ) : null}
          </div>
        ) : null}

        <Button
          type="submit"
          className="w-full"
          loading={registerMutation.isPending}
        >
          {registerMutation.isPending ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
        </Button>
      </form>
    </AuthCard>
  );
}

export default RegisterPage;
