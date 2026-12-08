import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { Logo } from '../components/brand/logo';
import { SkyBackdrop } from '../components/sky/sky-backdrop';
import { Button } from '../components/ui/button';
import { EmptyState } from '../components/ui/empty-state';

export function ErrorPage() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <div className="relative isolate flex min-h-dvh flex-col text-foreground">
      <SkyBackdrop />
      <title>Không thể mở trang · SkyCinema</title>
      <header className="border-b border-border bg-card/85 backdrop-blur">
        <div className="page-container flex h-[72px] items-center">
          <Link
            to="/"
            aria-label="SkyCinema, về trang chủ"
            className="rounded-control"
          >
            <Logo />
          </Link>
        </div>
      </header>
      <main className="page-container flex flex-1 items-center justify-center py-16">
        <EmptyState
          variant={notFound ? 'not-found' : 'error'}
          headingLevel={1}
          title={notFound ? 'Bạn đang lạc giữa tầng mây' : 'Không thể mở trang'}
          description={
            notFound
              ? 'Trang bạn tìm không tồn tại hoặc đã được chuyển đi.'
              : 'Đã có lỗi khi tải trang. Vui lòng thử lại hoặc về trang chủ.'
          }
          action={
            <>
              <Button onClick={() => window.location.reload()}>Thử lại</Button>
              <Button asChild variant="secondary">
                <Link to="/">Về trang chủ</Link>
              </Button>
            </>
          }
        />
      </main>
    </div>
  );
}
