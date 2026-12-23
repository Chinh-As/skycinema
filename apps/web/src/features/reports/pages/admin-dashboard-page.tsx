import { Link } from 'react-router-dom';
import {
  Building2,
  ChartColumn,
  Film,
  Popcorn,
  Ticket,
  Users,
} from 'lucide-react';
import { AdminPageHeader } from '../../../components/admin/admin-page-header';
import { Button } from '../../../components/ui/button';
import { formatPrice } from '../../../lib/format';
import { useAuth } from '../../auth/auth-context';
import { useReportsSummary } from '../hooks';

function defaultRange() {
  const to = new Date();
  const from = new Date(to.getTime() - 29 * 86_400_000);
  const fmt = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
      d,
    );
  return { from: fmt(from), to: fmt(to) };
}

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const range = defaultRange();
  const summary = useReportsSummary({
    from: range.from,
    to: range.to,
    granularity: 'day',
  });
  const kpis = summary.data?.kpis;

  const cards = [
    {
      label: 'Doanh thu 30 ngày',
      value: kpis ? formatPrice(kpis.revenueVnd) : '—',
      icon: ChartColumn,
    },
    {
      label: 'Vé đã bán',
      value: kpis ? String(kpis.ticketsSold) : '—',
      icon: Ticket,
    },
    {
      label: 'Tỷ lệ lấp đầy',
      value: kpis ? `${kpis.occupancyRatePct}%` : '—',
      icon: Building2,
    },
    {
      label: 'Doanh thu combo',
      value: kpis ? formatPrice(kpis.comboRevenueVnd) : '—',
      icon: Popcorn,
    },
  ];

  return (
    <div className="grid gap-6">
      <title>Tổng quan quản trị · SkyCinema</title>
      <AdminPageHeader
        title="Tổng quan quản trị"
        sampleData={false}
        actions={
          <Button asChild>
            <Link to="/admin/reports">Xem báo cáo chi tiết</Link>
          </Button>
        }
      />
      <p className="-mt-4 text-sm text-muted-foreground">
        Theo dõi vận hành SkyCinema ({range.from} đến {range.to}).
      </p>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="rounded-panel border border-border bg-card p-5 shadow-panel"
          >
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              <span>{label}</span>
              <Icon className="size-4 text-primary" aria-hidden="true" />
            </div>
            <p className="mt-2 font-display text-3xl font-semibold text-foreground tabular-nums">
              {summary.isPending ? '…' : value}
            </p>
          </div>
        ))}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Link
          to="/admin/bookings"
          className="rounded-panel border border-border bg-card p-5 shadow-panel transition-colors hover:bg-secondary/50"
        >
          <Ticket className="size-5 text-primary" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-semibold">
            Đặt chỗ & soát vé
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Tra cứu đơn, check-in QR và đối soát hoàn tiền trễ hạn.
          </p>
        </Link>
        <Link
          to="/admin/showtimes"
          className="rounded-panel border border-border bg-card p-5 shadow-panel transition-colors hover:bg-secondary/50"
        >
          <Film className="size-5 text-primary" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-semibold">
            Lịch chiếu & combo
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Quản lý suất chiếu, bảng giá và combo theo từng rạp.
          </p>
        </Link>
        {user?.role === 'admin' ? (
          <Link
            to="/admin/users"
            className="rounded-panel border border-border bg-card p-5 shadow-panel transition-colors hover:bg-secondary/50"
          >
            <Users className="size-5 text-primary" aria-hidden="true" />
            <h2 className="mt-3 font-display text-xl font-semibold">
              Người dùng
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Phân vai trò, gán cụm rạp và khóa tài khoản ngay lập tức.
            </p>
          </Link>
        ) : null}
      </section>
    </div>
  );
}
