import { useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { getHealth } from '../lib/api';

const BOOKING_SHORTCUTS = [
  {
    title: 'Chọn & giữ ghế',
    description: 'Sơ đồ phòng chiếu, ghế VIP/đôi và giữ chỗ 5 phút.',
    to: '/showtimes/demo-showtime-01/seats',
  },
  {
    title: 'Combo & Checkout',
    description: 'Thêm bắp nước, điền thông tin nhận vé điện tử.',
    to: '/checkout/demo-booking-02',
  },
  {
    title: 'Vé của tôi',
    description: 'Theo dõi vé sắp chiếu, đơn chờ thanh toán và lịch sử.',
    to: '/bookings',
  },
  {
    title: 'Tra cứu vé khách lẻ',
    description: 'Tìm lại vé nhanh bằng mã đặt chỗ và email.',
    to: '/lookup',
  },
  {
    title: 'Chi tiết vé QR',
    description: 'Xem mã QR, bản chụp giá và chính sách hủy hoàn tiền.',
    to: '/bookings/demo-booking-01',
  },
  {
    title: 'Quản lý & Soát vé',
    description: 'Điều hành đặt chỗ và check-in tại quầy rạp.',
    to: '/admin/check-in',
  },
] as const;

const MODULE_SPACES = [
  {
    title: 'Tài khoản & phân quyền',
    description: 'Đăng nhập, đăng ký và hồ sơ khách hàng.',
    to: '/login',
  },
  {
    title: 'Phim & tìm kiếm',
    description: 'Danh sách phim đang chiếu, sắp chiếu và bộ lọc.',
    to: '/movies',
  },
  {
    title: 'Rạp & suất chiếu',
    description: 'Quản lý cụm rạp, phòng chiếu và lịch chiếu.',
    to: '/admin/cinemas',
  },
  {
    title: 'Đặt chỗ & vé',
    description: 'Luồng giữ ghế, combo, tra cứu và soát vé QR.',
    to: '/bookings',
  },
  {
    title: 'Thanh toán & báo cáo',
    description: 'Cổng thanh toán giả lập và thống kê doanh thu.',
    to: '/payments',
  },
] as const;

export default function Home() {
  const query = useQuery({ queryKey: ['health'], queryFn: getHealth });

  return (
    <div className="sky-page-enter space-y-10 py-8 sm:py-12">
      <section className="relative overflow-hidden rounded-2xl border border-sky-200 bg-gradient-to-br from-white via-sky-50/70 to-sky-100/80 p-6 sm:p-10">
        <div className="max-w-2xl space-y-5">
          <h1 className="text-3xl font-extrabold leading-[1.12] tracking-tight text-foreground sm:text-5xl">
            Đặt vé xem phim nhanh và rõ ràng tại SkyCinema
          </h1>
          <p className="max-w-[60ch] text-base text-muted-foreground">
            Chọn suất chiếu, giữ ghế trực quan theo thời gian thực và nhận vé
            điện tử QR ngay trên trình duyệt.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Button asChild className="gap-2">
              <Link to="/showtimes/demo-showtime-01/seats">
                <span>Mở trang chọn ghế mẫu</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline"
            >
              Kiểm tra kết nối máy chủ
            </button>
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            {query.isPending
              ? 'Đang kiểm tra trạng thái Core API…'
              : query.isError
                ? 'Core API hiện chưa bật; các màn hình đặt chỗ đang chạy dữ liệu xem trước.'
                : 'Core API đang hoạt động bình thường.'}
          </p>
        </div>
      </section>

      <section aria-labelledby="booking-flows-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="booking-flows-heading"
            className="text-xl font-semibold text-foreground"
          >
            Luồng đặt vé &amp; vận hành đã hoàn thiện
          </h2>
          <Link
            to="/admin/bookings"
            className="text-sm font-semibold text-primary hover:underline"
          >
            Mở bảng quản lý đặt chỗ
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BOOKING_SHORTCUTS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="group flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-sky-300 hover:bg-sky-50/40"
            >
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-foreground group-hover:text-primary">
                  {item.title}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {item.description}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
                <span>Mở màn hình</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="module-spaces-heading"
        className="space-y-4 border-t border-border pt-8"
      >
        <h2
          id="module-spaces-heading"
          className="text-xl font-semibold text-foreground"
        >
          Các phân hệ trong ứng dụng
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MODULE_SPACES.map((mod) => (
            <Link
              key={mod.to}
              to={mod.to}
              className="rounded-2xl border border-border bg-card p-5 transition-[border-color,background-color] duration-150 ease-out hover:border-sky-300 hover:bg-sky-50/40"
            >
              <h3 className="text-base font-semibold text-foreground">
                {mod.title}
              </h3>
              <p className="mt-1.5 text-sm text-muted-foreground">
                {mod.description}
              </p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
