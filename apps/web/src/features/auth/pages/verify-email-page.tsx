import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
import { resendVerificationEmail, verifyEmailAccount } from '../api';
import { AuthCard } from '../components/auth-card';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const initialEmail = searchParams.get('email')?.trim() ?? '';
  const [verified, setVerified] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(Boolean(token));

  useEffect(() => {
    if (!token) return;
    let active = true;
    void verifyEmailAccount({ token })
      .then(() => {
        if (active) setVerified(true);
      })
      .catch((error) => {
        if (!active) return;
        setVerifyError(
          error instanceof ApiError
            ? error.message
            : 'Không thể xác thực email lúc này. Vui lòng thử lại.',
        );
      })
      .finally(() => {
        if (active) setVerifying(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResendVerificationRequest>({
    resolver: zodResolver(resendVerificationRequestSchema),
    defaultValues: { email: initialEmail },
  });

  const resendMutation = useMutation({
    mutationFn: resendVerificationEmail,
  });

  return (
    <AuthCard
      title="Xác thực email"
      description="Kích hoạt tài khoản SkyCinema của bạn bằng liên kết xác thực gửi qua email."
      footer={
        <Link
          to="/login"
          className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
        >
          Quay lại đăng nhập
        </Link>
      }
    >
      {verifying ? (
        <div
          role="status"
          className="rounded-control border border-border bg-secondary px-4 py-3 text-sm text-foreground"
        >
          Đang xác thực địa chỉ email của bạn...
        </div>
      ) : null}

      {verified ? (
        <div className="space-y-4">
          <div
            role="status"
            className="rounded-control border border-success/40 bg-success/10 px-4 py-3 text-sm text-foreground"
          >
            Email đã được xác thực thành công. Bạn có thể đăng nhập ngay bây
            giờ.
          </div>
          <Button asChild className="w-full">
            <Link to="/login">Đăng nhập ngay</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {verifyError ? (
            <div
              role="alert"
              className="rounded-control border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {verifyError}
            </div>
          ) : null}

          <form
            onSubmit={(e) =>
              void handleSubmit((v) => resendMutation.mutate(v))(e)
            }
            noValidate
            className="space-y-3"
          >
            <p className="text-sm text-muted-foreground">
              Chưa nhận được email hoặc liên kết đã hết hạn? Nhập email để gửi
              lại liên kết xác thực.
            </p>
            <div className="space-y-1.5">
              <label
                htmlFor="verify-email-input"
                className="text-sm font-medium text-foreground"
              >
                Email
              </label>
              <Input
                id="verify-email-input"
                type="email"
                autoComplete="email"
                placeholder="ban@skycinema.vn"
                {...register('email')}
              />
              {errors.email ? (
                <p className="text-xs text-destructive">
                  {errors.email.message}
                </p>
              ) : null}
            </div>
            {resendMutation.isSuccess ? (
              <div
                role="status"
                className="rounded-control border border-success/40 bg-success/10 px-4 py-3 text-sm text-foreground"
              >
                Nếu email tồn tại và chưa xác thực, chúng tôi đã gửi liên kết
                mới vào hộp thư của bạn.
              </div>
            ) : null}
            <Button
              type="submit"
              className="w-full"
              disabled={resendMutation.isPending}
            >
              {resendMutation.isPending
                ? 'Đang gửi...'
                : 'Gửi lại email xác thực'}
            </Button>
          </form>
        </div>
      )}
    </AuthCard>
  );
}

export default VerifyEmailPage;
