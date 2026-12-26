import { ArrowUpRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../../components/brand/logo';
import { useCinemas } from '../../features/movies/hooks/use-showtimes';
import { CUSTOMER_NAV } from './nav-items';

const REPO_URL = 'https://github.com/Chinh-As/skycinema';

const MEMBERS = [
  {
    name: 'Nguyễn Trung Chính',
    task: 'Trưởng nhóm. Thanh toán, email, báo cáo, triển khai',
  },
  {
    name: 'Nguyễn Lê Đức Nhật',
    task: 'Tài khoản, phân quyền, đăng nhập Google',
  },
  {
    name: 'Đặng Quốc An',
    task: 'Phim, trang chủ, lịch chiếu, trợ lý Mây',
  },
  {
    name: 'Phan Văn Việt',
    task: 'Rạp, sơ đồ ghế, suất chiếu, giá vé',
  },
  {
    name: 'Nguyễn Anh Thái',
    task: 'Đặt chỗ, vé QR, soát vé, ghế trực tiếp',
  },
];

const linkClass =
  'flight-link inline-flex min-h-9 items-center rounded-sm text-[#c3dcf0] hover:text-white';

function FooterColumn({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div>
      <h2 className="mb-2 font-display text-xl leading-tight">{title}</h2>
      {children}
    </div>
  );
}

function PlaneTrail() {
  return (
    <svg
      viewBox="0 0 236 56"
      fill="none"
      aria-hidden="true"
      className="mt-3 w-52"
    >
      <path
        d="M2 32c22-2 38 6 58 5 24-1 34-12 30-22-3-8-15-9-20-1-6 10 6 25 26 30 30 8 62 2 92-15"
        stroke="var(--color-gold)"
        strokeWidth="1.8"
        strokeDasharray="6 5"
        strokeLinecap="round"
      />
      <path d="M176 20 234 2l-24 32-9-10z" fill="var(--color-cream)" />
      <path d="M176 20 234 2l-33 22-6 14z" fill="#e8c88f" />
      <path d="M201 24 234 2l-39 36z" fill="#c99f5f" />
    </svg>
  );
}

function GithubMark() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      className="size-5 shrink-0"
    >
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function SiteFooter() {
  const cinemas = useCinemas({ enabled: false });

  return (
    <footer className="surface-dark relative text-[15px] text-white [--flight-color:var(--color-gold)]">
      <div aria-hidden="true" className="footer-ridge pointer-events-none" />
      <div className="bg-footer">
        <div className="page-container grid gap-8 pt-6 pb-9 sm:grid-cols-2 lg:grid-cols-[1.3fr_0.8fr_1.1fr_1.7fr]">
          <div>
            <Link
              to="/"
              aria-label="SkyCinema, về trang chủ"
              className="inline-flex min-h-11 items-center rounded-control"
            >
              <Logo />
            </Link>
            <p className="mt-1 text-white/80">Mỗi bộ phim, một bầu trời</p>
            <PlaneTrail />
          </div>

          <FooterColumn title="Khám phá">
            <nav aria-label="Liên kết cuối trang">
              <ul>
                {CUSTOMER_NAV.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to} className={linkClass}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </FooterColumn>

          <FooterColumn title="Rạp SkyCinema">
            {cinemas.data?.length ? (
              <ul>
                {cinemas.data.map((cinema) => (
                  <li key={cinema.id}>
                    <Link
                      to={`/showtimes?cinema=${cinema.id}`}
                      className={linkClass}
                    >
                      {cinema.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Link to="/showtimes" className={linkClass}>
                Xem lịch chiếu theo rạp
              </Link>
            )}
          </FooterColumn>

          <FooterColumn title="Về đồ án">
            <p className="leading-7 text-white/80">
              Đồ án môn Phát triển ứng dụng web (CSC13008), Khoa Công nghệ thông
              tin, Trường Đại học Khoa học tự nhiên, ĐHQG-HCM.
            </p>
            <a
              href={REPO_URL}
              className="flight-link mt-1 inline-flex min-h-11 items-center gap-2 rounded-sm font-semibold text-gold hover:text-gold-hover"
            >
              <GithubMark />
              Mã nguồn trên GitHub
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </a>
          </FooterColumn>
        </div>

        <section aria-labelledby="footer-members" className="page-container">
          <div className="border-t border-white/35 py-6">
            <h2
              id="footer-members"
              className="mb-3 font-display text-xl leading-tight"
            >
              Nhóm thực hiện
            </h2>
            <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-5">
              {MEMBERS.map((member) => (
                <li key={member.name}>
                  <p className="font-semibold">{member.name}</p>
                  <p className="text-sm leading-6 text-white/80">
                    {member.task}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-label="Nguồn dữ liệu phim" className="page-container">
          <div className="flex flex-col gap-3 border-t border-white/35 pt-5 pb-8 text-sm text-white/80 md:flex-row md:items-center md:gap-6">
            <a
              href="https://www.themoviedb.org"
              className="inline-flex min-h-11 shrink-0 items-center self-start rounded-control"
              aria-label="TMDB, nguồn thông tin và hình ảnh phim"
            >
              <img
                src="/tmdb-logo.svg"
                alt="TMDB"
                width="70"
                height="50"
                loading="lazy"
              />
            </a>
            <div className="leading-6">
              <p lang="en">
                This product uses the TMDB API but is not endorsed or certified
                by TMDB.
              </p>
              <p>
                Thông tin và hình ảnh phim được cung cấp bởi TMDB. Lịch chiếu và
                giá vé do SkyCinema quản lý.
              </p>
            </div>
            <p className="md:ml-auto md:shrink-0 md:pr-16">© 2026 SkyCinema</p>
          </div>
        </section>
      </div>
    </footer>
  );
}
