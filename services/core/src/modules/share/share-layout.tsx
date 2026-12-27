import type { ReactNode } from 'react';
import { SHARE_STYLES } from './share-styles';
import { ShareThemeSwitch } from './share-theme-switch';

export const SITE_NAME = 'SkyCinema';

const NAV = [
  { href: '/movies', label: 'Phim' },
  { href: '/showtimes', label: 'Lịch chiếu' },
  { href: '/lookup', label: 'Tra cứu vé' },
];

const MEMBERS = [
  {
    name: 'Nguyễn Trung Chính',
    task: 'Trưởng nhóm. Thanh toán, email, báo cáo, triển khai',
  },
  {
    name: 'Nguyễn Lê Đức Nhật',
    task: 'Tài khoản, phân quyền, đăng nhập Google',
  },
  { name: 'Đặng Quốc An', task: 'Phim, trang chủ, lịch chiếu, trợ lý Mây' },
  { name: 'Phan Văn Việt', task: 'Rạp, sơ đồ ghế, suất chiếu, giá vé' },
  { name: 'Nguyễn Anh Thái', task: 'Đặt chỗ, vé QR, soát vé, ghế trực tiếp' },
];

function Logo() {
  return (
    <a className="logo" href="/" aria-label="SkyCinema, về trang chủ">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6.5 17a3.5 3.5 0 0 1-.6-6.95 5.5 5.5 0 0 1 10.6-1.3A4 4 0 0 1 17.5 17Z" />
        <path d="M9 17v4M15 17v4M6 21h12" />
      </svg>
      {SITE_NAME}
    </a>
  );
}

function FlightLink({ href, label }: { href: string; label: string }) {
  return (
    <a className="flight-link" href={href}>
      {label}
      <svg className="flight-plane" viewBox="0 0 28 18" aria-hidden="true">
        <path d="M0 6.5 28 0 6 10.8Z" />
        <path d="M10.4 11.4 28 0 20 16Z" />
        <path d="M6 10.8 28 0 5.6 17.4Z" opacity=".55" />
      </svg>
    </a>
  );
}

function AccountLinks() {
  return (
    <>
      <a className="login" href="/login">
        Đăng nhập
      </a>
      <a className="button second small" href="/register">
        Đăng ký
      </a>
    </>
  );
}

function Header() {
  return (
    <header>
      <div className="wrap bar">
        <Logo />
        <nav className="wide" aria-label="Điều hướng chính">
          {NAV.map((item) => (
            <FlightLink key={item.href} {...item} />
          ))}
        </nav>
        <div className="wide account">
          <div data-sky-control hidden>
            <ShareThemeSwitch />
          </div>
          <AccountLinks />
        </div>
        <details className="menu">
          <summary aria-label="Menu">
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 5h16M4 12h16M4 19h16" />
            </svg>
          </summary>
          <div className="panel">
            <nav aria-label="Điều hướng chính trên di động">
              <a href="/">Trang chủ</a>
              {NAV.map((item) => (
                <a key={item.href} href={item.href}>
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="row" data-sky-control hidden>
              <span>Giao diện</span>
              <ShareThemeSwitch />
            </div>
            <div className="row">
              <AccountLinks />
            </div>
          </div>
        </details>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer>
      <div className="ridge" aria-hidden="true" />
      <div className="ground">
        <div className="wrap columns">
          <div>
            <Logo />
            <p>Mỗi bộ phim, một bầu trời</p>
          </div>
          <div>
            <h2>Khám phá</h2>
            <nav aria-label="Liên kết cuối trang">
              {NAV.map((item) => (
                <a key={item.href} href={item.href}>
                  {item.label}
                </a>
              ))}
            </nav>
          </div>
          <div>
            <h2>Rạp SkyCinema</h2>
            <a href="/showtimes">Xem lịch chiếu theo rạp</a>
          </div>
          <div>
            <h2>Về đồ án</h2>
            <p>
              Đồ án môn Phát triển ứng dụng web (CSC13008), Khoa Công nghệ thông
              tin, Trường Đại học Khoa học tự nhiên, ĐHQG-HCM.
            </p>
            <a className="gold" href="https://github.com/Chinh-As/skycinema">
              Mã nguồn trên GitHub
            </a>
          </div>
        </div>
        <div className="wrap">
          <section className="ruled" aria-labelledby="footer-members">
            <h2 id="footer-members">Nhóm thực hiện</h2>
            <ul className="members">
              {MEMBERS.map((member) => (
                <li key={member.name}>
                  <strong>{member.name}</strong>
                  <br />
                  {member.task}
                </li>
              ))}
            </ul>
          </section>
          <section className="ruled source" aria-label="Nguồn dữ liệu phim">
            <a href="https://www.themoviedb.org">
              <img
                src="/tmdb-logo.svg"
                alt="TMDB, nguồn thông tin và hình ảnh phim"
                width={70}
                height={50}
                loading="lazy"
              />
            </a>
            <p>
              <span lang="en">
                This product uses the TMDB API but is not endorsed or certified
                by TMDB.
              </span>
              <br />
              Thông tin và hình ảnh phim được cung cấp bởi TMDB. Lịch chiếu và
              giá vé do SkyCinema quản lý.
            </p>
            <p>© 2026 SkyCinema</p>
          </section>
        </div>
      </div>
    </footer>
  );
}

function Balloon() {
  return (
    <svg className="balloon" viewBox="0 0 24 32">
      <path d="M12 1C6.2 1 2 5.4 2 11c0 5.2 4.6 9.6 8 12h4c3.4-2.4 8-6.8 8-12C22 5.4 17.8 1 12 1z" />
      <path
        d="M12 1c-2.6 0-4.2 4.6-4.2 10S9.8 20.6 11 23h2c1.2-2.4 3.2-6.6 3.2-12S14.6 1 12 1z"
        fill="#fff"
        opacity=".35"
      />
      <path d="M10 23l1 4M14 23l-1 4" stroke="#7a5a44" strokeWidth=".8" />
      <rect x="10" y="27" width="4" height="3.4" rx=".6" fill="#8a5a3c" />
    </svg>
  );
}

function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <span className="cloud far" />
      <span className="veil" />
      <span className="light" />
      <span className="cloud near" />
      <Balloon />
      <Balloon />
      <Balloon />
      <span className="reading" />
    </div>
  );
}

export function ShareLayout({
  title,
  heading,
  head,
  children,
}: {
  title: string;
  heading?: string;
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    <html lang="vi" data-sky="day">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        {head}
        <meta name="theme-color" content="#102F50" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <style>{SHARE_STYLES}</style>
        <script src="/theme-init.js" />
        <script src="/share-page.js" defer />
      </head>
      <body>
        <Backdrop />
        <a className="skip" href="#content">
          Đến nội dung chính
        </a>
        <Header />
        <main id="content" tabIndex={-1}>
          {heading && (
            <div className="band">
              <span className="cloud" aria-hidden="true" />
              <div className="wrap">
                <h1>{heading}</h1>
              </div>
            </div>
          )}
          <div className={heading ? 'wrap content' : 'wrap content plain'}>
            {children}
          </div>
        </main>
        <Footer />
      </body>
    </html>
  );
}
