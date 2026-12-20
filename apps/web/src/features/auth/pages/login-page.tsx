import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  loginRequestSchema,
  sanitizeReturnTo,
  type LoginRequest,
} from '@skycinema/contracts';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ApiError } from '../../../lib/api';
import { loginAccount } from '../api';
import { useAuth } from '../auth-context';
import { AuthCard } from '../components/auth-card';
import { PasswordField } from '../components/password-field';

type LoginLocationState = {
  registeredEmail?: string;
  notice?: string;
} | null;

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const locationState = (location.state as LoginLocationState) ?? null;
  const safeReturnTo = sanitizeReturnTo(
    searchParams.get('redirect') ?? searchParams.get('returnTo'),
  );

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: {
      email: locationState?.registeredEmail ?? '',
      password: '',
    },
  });

  const loginMutation = useMutation({
    mutationFn: loginAccount,
    onSuccess: (response) => {
      setSession(response.data);
      navigate(safeReturnTo, { replace: true });
    },
  });

  const onSubmit = (values: LoginRequest) => {
    loginMutation.mutate(values);
  };

  const serverError =
    loginMutation.error instanceof ApiError
      ? loginMutation.error.message
      : loginMutation.isError
        ? 'Không thể đăng nhập lúc này. Vui lòng thử lại.'
        : null;

  return (
    <AuthCard
      title="Đăng nhập"
      description="Đăng nhập tài khoản SkyCinema để quản lý đặt chỗ, vé QR và ưu đãi thành viên."
      footer={
        <>
          Chưa có tài khoản?{' '}
          <Link
            to="/register"
            className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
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
        {locationState?.notice ? (
          <div
            role="status"
            className="rounded-control border border-success/30 bg-success-soft p-3 text-sm text-success"
          >
            {locationState.notice}
          </div>
        ) : null}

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
            <p
              id="login-email-error"
              role="alert"
              className="text-sm font-medium text-destructive"
            >
              {errors.email.message}
            </p>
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
            className="text-sm font-semibold text-accent-foreground underline-offset-4 hover:underline"
          >
            Quên mật khẩu?
          </Link>
        </div>

        {serverError ? (
          <div
            role="alert"
            className="space-y-2 rounded-control border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive"
          >
            <p>{serverError}</p>
            {loginMutation.error instanceof ApiError &&
            loginMutation.error.code === 'EMAIL_NOT_VERIFIED' ? (
              <Link
                to={`/verify-email?email=${encodeURIComponent(getValues('email').trim())}`}
                className="inline-block font-semibold underline underline-offset-4"
              >
                Gửi lại email xác thực
              </Link>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-3 pt-1">
          <Button
            type="submit"
            className="w-full"
            loading={loginMutation.isPending}
          >
            {loginMutation.isPending ? 'Đang đăng nhập…' : 'Đăng nhập'}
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
          <p
            id="google-login-note"
            className="text-center text-xs text-muted-foreground"
          >
            Tính năng mở rộng Google Login sẽ được tích hợp ở Tuần 4.
          </p>
        </div>
      </form>
    </AuthCard>
  );
}

export default LoginPage;
