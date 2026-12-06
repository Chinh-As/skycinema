import { Link, NavLink, Outlet } from 'react-router-dom';
export function CustomerLayout() {
  return (
    <div className="legacy">
      <a className="skip" href="#content">
        Đến nội dung
      </a>
      <header>
        <div className="shell header">
          <Link className="brand" to="/">
            SkyCinema<span>Chọn phim hay, đặt vé ngay.</span>
          </Link>
          <nav aria-label="Điều hướng chính">
            <NavLink to="/movies">Phim</NavLink>
            <NavLink to="/login">Tài khoản</NavLink>
            <NavLink to="/admin">Quản trị</NavLink>
          </nav>
        </div>
      </header>
      <main id="content" className="shell">
        <Outlet />
      </main>
      <footer className="shell">
        SkyCinema · Không gian phát triển chung của nhóm
      </footer>
    </div>
  );
}
