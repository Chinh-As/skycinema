import { Link } from 'react-router-dom';
import { Logo } from '../../components/brand/logo';
import { CUSTOMER_NAV } from './nav-items';

export function SiteFooter() {
  return (
    <footer className="relative isolate overflow-hidden border-t border-white/60">
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-cover bg-bottom"
        style={{ backgroundImage: 'var(--footer-horizon)' }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-background/60"
      />
      <div className="page-container flex flex-col gap-6 py-10 md:flex-row md:items-center md:justify-between">
        <Link
          to="/"
          aria-label="SkyCinema, về trang chủ"
          className="w-fit rounded-control"
        >
          <Logo />
        </Link>
        <nav aria-label="Liên kết cuối trang">
          <ul className="flex flex-wrap gap-x-8 gap-y-2">
            {CUSTOMER_NAV.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="inline-flex min-h-11 items-center text-[15px] font-semibold hover:underline hover:underline-offset-4"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <section
        aria-labelledby="tmdb-credits"
        className="page-container pb-6 text-sm text-muted-foreground"
      >
        <h2 id="tmdb-credits" className="mb-2 font-semibold text-foreground">
          Nguồn dữ liệu phim
        </h2>
        <a
          href="https://www.themoviedb.org"
          className="inline-flex min-h-11 items-center rounded-control"
          aria-label="TMDB — nguồn thông tin và hình ảnh phim"
        >
          <img
            src="/tmdb-logo.svg"
            alt="TMDB"
            width="70"
            height="50"
            loading="lazy"
          />
        </a>
        <p>
          This product uses the TMDB API but is not endorsed or certified by
          TMDB.
        </p>
        <p>
          Thông tin và hình ảnh một số phim được cung cấp bởi TMDB. Lịch chiếu
          và giá vé do SkyCinema quản lý.
        </p>
      </section>
      <div className="page-container pb-6">
        <p className="text-sm text-muted-foreground">
          © 2026 SkyCinema · Đồ án môn Phát triển ứng dụng web
        </p>
      </div>
    </footer>
  );
}
