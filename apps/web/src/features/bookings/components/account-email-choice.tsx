import { Button } from '@/components/ui/button';

type Props = {
  email: string | undefined;
  disabled: boolean;
  onSelect: (email: string) => void;
};

export function AccountEmailChoice({ email, disabled, onSelect }: Props) {
  if (!email) return null;
  return (
    <div className="space-y-2 text-sm">
      <p className="break-all text-muted-foreground">
        Email tài khoản đang đăng nhập: {email}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => onSelect(email)}
      >
        Dùng email tài khoản để nhận vé
      </Button>
      <p className="text-muted-foreground">
        Vé QR được gửi sau khi thanh toán được xác nhận. Bạn có thể nhập địa chỉ
        nhận khác ở ô trên.
      </p>
    </div>
  );
}
