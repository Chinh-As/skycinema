import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { EmptyState } from '../components/ui/empty-state';

export default function NotFound() {
  return (
    <>
      <title>Không tìm thấy trang · SkyCinema</title>
      <div className="page-container py-16">
        <EmptyState
          variant="not-found"
          headingLevel={1}
          title="Bạn đang lạc giữa tầng mây"
          description="Trang bạn tìm không tồn tại hoặc đã được chuyển đi."
          action={
            <>
              <Button asChild>
                <Link to="/">Về trang chủ</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link to="/movies">Xem phim đang chiếu</Link>
              </Button>
            </>
          }
        />
      </div>
    </>
  );
}
