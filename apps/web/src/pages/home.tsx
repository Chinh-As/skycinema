import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getHealth } from '../lib/api';
import { Button } from '../components/ui/button';
export default function Home() {
  const query = useQuery({ queryKey: ['health'], queryFn: getHealth });
  return (
    <div className="legacy">
      <div className="shell">
        <section className="hero">
          <p className="eyebrow">SKYCINEMA · KHUNG DỰ ÁN</p>
          <h1>
            Cùng xây dựng
            <br />
            trải nghiệm điện ảnh.
          </h1>
          <p>
            Nền tảng chung đã sẵn sàng để nhóm phát triển các mô-đun. Đây chưa
            phải bản bán vé hoàn chỉnh.
          </p>
          <div className="actions">
            <Button asChild>
              <Link to="/movies">Mô-đun phim</Link>
            </Button>
            <Button variant="outline" onClick={() => void query.refetch()}>
              Kiểm tra kết nối
            </Button>
          </div>
          <p role="status">
            {query.isPending
              ? 'Đang kiểm tra Core API…'
              : query.isError
                ? 'Chưa kết nối Core API. Hãy kiểm tra backend.'
                : 'Core API đang hoạt động ✓'}
          </p>
        </section>
        <section className="grid" aria-label="Các mô-đun">
          {[
            ['01', 'Tài khoản', '/login'],
            ['02', 'Phim & tìm kiếm', '/movies'],
            ['03', 'Rạp & suất chiếu', '/admin/cinemas'],
            ['04', 'Đặt chỗ & vé', '/bookings'],
            ['05', 'Thanh toán & báo cáo', '/payments'],
          ].map(([n, title, to]) => (
            <Link className="module" key={n} to={to}>
              <span>{n}</span>
              <h2>{title}</h2>
              <p>Không gian triển khai của thành viên {n}</p>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
