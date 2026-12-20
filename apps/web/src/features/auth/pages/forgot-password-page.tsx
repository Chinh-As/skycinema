import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  forgotPasswordRequestSchema,
  type ForgotPasswordRequest,
} from '@skycinema/contracts';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ApiError } from '../../../lib/api';
import { forgotPassword } from '../api';
import { AuthCard } from '../components/auth-card';

const RESEND_COOLDOWN_SECONDS = 60;

export function ForgotPasswordPage() {
  const [cooldown, setCooldown] = useState(0);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordRequest>({
    resolver: zodResolver(forgotPasswordRequestSchema),
    defaultValues: { email: '' },
  });

  const forgotMutation = useMutation({
    mutationFn: forgotPassword,
    onSuccess: (response) => {
      setSuccessMessage(response.data.message);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    },
  });

  const onSubmit = (values: ForgotPasswordRequest) => {
    setSuccessMessage(null);
    forgotMutation.mutate(values);
  };

  const serverError =
    forgotMutation.error instanceof ApiError
      ? forgotMutation.error.message
      : forgotMutation.isError
        ? 'Không thể gửi yêu cầu lúc này. Vui lòng thử lại sau.'
        : null;

  return (
    <AuthCard
      title="Quên mật khẩu"
      description="Nhập email tài khoản của bạn. Nếu email tồn tại trong hệ thống, chúng tôi sẽ gửi liên kết đặt lại mật khẩu có hiệu lực trong 30 phút."
      footer={
        <>
          Đã nhớ mật khẩu?{' '}
          <Link
            to="/login"
            className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
          >
            Quay lại đăng nhập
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
            htmlFor="forgot-email"
            className="block text-sm font-semibold text-foreground"
          >
            Email tài khoản
          </label>
          <Input
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="ten@example.com"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'forgot-email-error' : undefined}
            {...register('email')}
          />
          {errors.email ? (
            <p
              id="forgot-email-error"
              role="alert"
              className="text-sm font-medium text-destructive"
            >
              {errors.email.message}
            </p>
          ) : null}
        </div>

        {successMessage ? (
          <div
            role="status"
            className="rounded-control border border-success/30 bg-success-soft p-3 text-sm text-success"
          >
            {successMessage}
          </div>
        ) : null}

        {serverError ? (
          <div
            role="alert"
            className="rounded-control border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive"
          >
            {serverError}
          </div>
        ) : null}

        <Button
          type="submit"
          className="w-full"
          disabled={cooldown > 0}
          loading={forgotMutation.isPending}
        >
          {forgotMutation.isPending
            ? 'Đang gửi hướng dẫn…'
            : cooldown > 0
              ? `Gửi lại hướng dẫn (${cooldown}s)`
              : 'Gửi hướng dẫn đặt lại mật khẩu'}
        </Button>
      </form>
    </AuthCard>
  );
}

export default ForgotPasswordPage;
