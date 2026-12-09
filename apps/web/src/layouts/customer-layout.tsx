import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/auth-context';

export function CustomerLayout() {
  const { user, isAuthenticated, logout } = useAuth();
  const canAccessAdmin =
    user?.role === 'admin' ||
    user?.role === 'manager' ||
    user?.role === 'staff';

  return (
    <>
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
            {isAuthenticated && user ? (
              <>
                <NavLink to="/profile">{user.fullName}</NavLink>
                {canAccessAdmin ? (
                  <NavLink to="/admin">Quản trị</NavLink>
                ) : null}
                <button
                  type="button"
                  onClick={logout}
                  className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-foreground hover:text-primary"
                >
                  Đăng xuất
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login">Tài khoản</NavLink>
                <NavLink to="/admin">Quản trị</NavLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main id="content" className="shell">
        <Outlet />
      </main>
      <footer className="shell">
        SkyCinema · Không gian phát triển chung của nhóm
      </footer>
    </>
  );
}
