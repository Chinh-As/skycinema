import { useLocation, Link } from 'react-router-dom';
import { Button } from '../components/ui/button';

export default function Placeholder() {
  const { pathname } = useLocation();
  return (
    <section className="mx-auto my-12 max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6 sm:p-8">
      <h1 className="text-2xl font-bold leading-snug text-foreground">
        Trang đang chờ tích hợp
      </h1>
      <p className="text-base text-muted-foreground">
        Đường dẫn{' '}
        <code className="font-semibold text-foreground">{pathname}</code> thuộc
        phân hệ đang được thành viên phát triển giao diện và kết nối API.
      </p>
      <div className="pt-2">
        <Button asChild variant="outline">
          <Link to="/">Về trang chủ</Link>
        </Button>
      </div>
    </section>
  );
}
