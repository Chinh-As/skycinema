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
import { requestPasswordReset } from '../api';
import { AuthCard } from '../components/auth-card';

export function ForgotPasswordPage() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordRequest>({
    resolver: zodResolver(forgotPasswordRequestSchema),
    defaultValues: { email: '' },
  });

  const mutation = useMutation({
    mutationFn: requestPasswordReset,
  });

  return (
    <AuthCard
      title="Quên mật khẩu"
      description="Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu an toàn."
      footer={
        <Link
          to="/login"
          className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
        >
          Quay lại đăng nhập
        </Link>
      }
    >
      <form
        onSubmit={(e) => void handleSubmit((v) => mutation.mutate(v))(e)}
        noValidate
        className="space-y-4"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="forgot-email"
            className="text-sm font-medium text-foreground"
          >
            Email
          </label>
          <Input
            id="forgot-email"
            type="email"
            autoComplete="email"
            placeholder="ban@skycinema.vn"
            {...register('email')}
          />
          {errors.email ? (
            <p className="text-xs text-destructive">{errors.email.message}</p>
          ) : null}
        </div>

        {mutation.isSuccess ? (
          <div
            role="status"
            className="rounded-control border border-success/40 bg-success/10 px-4 py-3 text-sm text-foreground"
          >
            Nếu địa chỉ email tồn tại trong hệ thống, liên kết đặt lại mật khẩu
            đã được gửi vào hộp thư của bạn.
          </div>
        ) : null}

        {mutation.isError ? (
          <div
            role="alert"
            className="rounded-control border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          >
            Không thể gửi yêu cầu lúc này. Vui lòng thử lại sau ít phút.
          </div>
        ) : null}

        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? 'Đang gửi...' : 'Gửi liên kết đặt lại'}
        </Button>
      </form>
    </AuthCard>
  );
}

export default ForgotPasswordPage;
