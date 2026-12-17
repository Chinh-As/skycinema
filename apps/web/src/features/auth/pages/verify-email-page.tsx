import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  resendVerificationRequestSchema,
  type ResendVerificationRequest,
} from '@skycinema/contracts';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ApiError } from '../../../lib/api';
import { resendVerification, verifyEmail } from '../api';
import { AuthCard } from '../components/auth-card';

type VerifyLocationState = {
  email?: string;
} | null;

const RESEND_COOLDOWN_SECONDS = 60;

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const locationState = (location.state as VerifyLocationState) ?? null;
  const tokenFromQuery = searchParams.get('token')?.trim() ?? '';
  const verifiedTokenRef = useRef<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  const verifyMutation = useMutation({
    mutationFn: verifyEmail,
  });

  const resendMutation = useMutation({
    mutationFn: resendVerification,
    onSuccess: () => {
      setCooldown(RESEND_COOLDOWN_SECONDS);
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResendVerificationRequest>({
    resolver: zodResolver(resendVerificationRequestSchema),
    defaultValues: {
      email: locationState?.email ?? '',
    },
  });

  useEffect(() => {
    if (!tokenFromQuery || verifiedTokenRef.current === tokenFromQuery) {
      return;
    }
    verifiedTokenRef.current = tokenFromQuery;
    verifyMutation.mutate({ token: tokenFromQuery });
  }, [tokenFromQuery, verifyMutation]);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const onResendSubmit = (values: ResendVerificationRequest) => {
    resendMutation.mutate(values);
  };

  const resendError =
    resendMutation.error instanceof ApiError
      ? resendMutation.error.message
      : resendMutation.isError
        ? 'Không thể gửi lại email xác thực. Vui lòng thử lại.'
        : null;

  const verifyError =
    verifyMutation.error instanceof ApiError
      ? verifyMutation.error.message
      : verifyMutation.isError
        ? 'Liên kết xác thực không hợp lệ hoặc đã hết hạn.'
        : null;

  return (
    <AuthCard
      title="Xác thực email"
      description="Hoàn tất bước xác minh địa chỉ email để kích hoạt tài khoản SkyCinema của bạn."
      footer={
        <>
          Quay lại trang{' '}
          <Link
            to="/login"
            className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
          >
            Đăng nhập
          </Link>
        </>
      }
    >
      {tokenFromQuery ? (
        <div className="space-y-4">
          {verifyMutation.isPending ? (
            <div
              role="status"
              className="rounded-control border border-border bg-muted p-4 text-sm text-foreground"
            >
              Đang kiểm tra mã xác thực email…
            </div>
          ) : null}

          {verifyMutation.isSuccess ? (
            <div className="space-y-4">
              <div
                role="status"
                className="rounded-control border border-success/30 bg-success-soft p-4 text-sm text-success"
              >
                {verifyMutation.data.data.message}
              </div>
              <Button asChild className="w-full">
                <Link to="/login">Đăng nhập ngay</Link>
              </Button>
            </div>
          ) : null}

          {verifyError ? (
            <div
              role="alert"
              className="rounded-control border border-destructive/30 bg-destructive-soft p-4 text-sm font-medium text-destructive"
            >
              {verifyError}
            </div>
          ) : null}
        </div>
      ) : (
        <div
          role="status"
          className="mb-5 rounded-control border border-border bg-accent p-4 text-sm text-accent-foreground"
        >
          {locationState?.email
            ? `Chúng tôi đã gửi liên kết xác thực đến ${locationState.email}. Vui lòng kiểm tra hộp thư (hoặc Mailpit ở môi trường local) để kích hoạt tài khoản.`
            : 'Vui lòng mở liên kết xác thực trong email của bạn hoặc nhập email bên dưới để nhận liên kết mới.'}
        </div>
      )}

      {!verifyMutation.isSuccess ? (
        <form
          onSubmit={(event) => void handleSubmit(onResendSubmit)(event)}
          noValidate
          className="mt-4 space-y-4"
        >
          <div className="space-y-2">
            <label
              htmlFor="verify-resend-email"
              className="block text-sm font-semibold text-foreground"
            >
              Gửi lại email xác thực
            </label>
            <Input
              id="verify-resend-email"
              type="email"
              autoComplete="email"
              placeholder="ten@example.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={
                errors.email ? 'verify-resend-email-error' : undefined
              }
              {...register('email')}
            />
            {errors.email ? (
              <p
                id="verify-resend-email-error"
                role="alert"
                className="text-sm font-medium text-destructive"
              >
                {errors.email.message}
              </p>
            ) : null}
          </div>

          {resendMutation.isSuccess ? (
            <div
              role="status"
              className="rounded-control border border-success/30 bg-success-soft p-3 text-sm text-success"
            >
              {resendMutation.data.data.message}
            </div>
          ) : null}

          {resendError ? (
            <div
              role="alert"
              className="rounded-control border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive"
            >
              {resendError}
            </div>
          ) : null}

          <Button
            type="submit"
            variant="outline"
            className="w-full"
            disabled={cooldown > 0}
            loading={resendMutation.isPending}
          >
            {cooldown > 0
              ? `Gửi lại sau ${cooldown}s`
              : 'Gửi lại email xác thực'}
          </Button>
        </form>
      ) : null}
    </AuthCard>
  );
}

export default VerifyEmailPage;
