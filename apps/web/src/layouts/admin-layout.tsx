import { Link, Outlet } from 'react-router-dom';
export function AdminLayout() {
  return (
    <div className="legacy">
      <div className="admin">
        <aside>
          <Link className="brand" to="/">
            SkyCinema
          </Link>
          <p>Quản trị hệ thống</p>
          <nav aria-label="Quản trị">
            <Link to="/admin/users">Người dùng</Link>
            <Link to="/admin/movies">Phim</Link>
            <Link to="/admin/cinemas">Rạp & suất chiếu</Link>
            <Link to="/admin/bookings">Đặt chỗ & vé</Link>
            <Link to="/admin/reports">Báo cáo</Link>
          </nav>
          <small>
            Khung giao diện. Chưa tích hợp đăng nhập; chưa có dữ liệu riêng tư.
          </small>
        </aside>
        <main id="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
