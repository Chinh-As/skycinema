import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import type { ReportGranularity } from '@skycinema/contracts';
import { AdminPageHeader } from '../../../components/admin/admin-page-header';
import { Button } from '../../../components/ui/button';
import { Field } from '../../../components/ui/field';
import { Input } from '../../../components/ui/input';
import { Select } from '../../../components/ui/select';
import { formatPrice } from '../../../lib/format';
import { useAuth } from '../../auth/auth-context';
import { downloadReportsCsv } from '../api';
import { useReportFilters, useReportsSummary } from '../hooks';

function todayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());
}

function thirtyDaysAgoKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(Date.now() - 29 * 86_400_000));
}

export default function AdminReportsPage() {
  const { accessToken } = useAuth();
  const [from, setFrom] = useState(thirtyDaysAgoKey);
  const [to, setTo] = useState(todayKey);
  const [granularity, setGranularity] = useState<ReportGranularity>('day');
  const [cinemaId, setCinemaId] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [movieId, setMovieId] = useState('');
  const filters = useReportFilters();
  const cinemaOptions = filters.data?.cinemas ?? [];
  const movieOptions = filters.data?.movies ?? [];
  const isDateRangeInvalid = !from || !to || from > to;

  const summary = useReportsSummary(
    {
      from,
      to,
      granularity,
      cinemaId: cinemaId || undefined,
      movieId: movieId || undefined,
    },
    { enabled: !isDateRangeInvalid },
  );
  const data = summary.data;

  const handleExport = () => {
    setExportError(null);
    setExporting(true);
    void downloadReportsCsv(
      {
        from,
        to,
        cinemaId: cinemaId || undefined,
        movieId: movieId || undefined,
      },
      accessToken,
    )
      .catch((err: unknown) => {
        setExportError(
          err instanceof Error
            ? err.message
            : 'Không thể xuất báo cáo CSV lúc này.',
        );
      })
      .finally(() => setExporting(false));
  };

  return (
    <div className="grid gap-6">
      <title>Báo cáo doanh thu · SkyCinema</title>
      <AdminPageHeader
        title="Báo cáo doanh thu"
        sampleData={false}
        actions={
          <Button
            type="button"
            variant="outline"
            disabled={exporting || summary.isError || isDateRangeInvalid}
            onClick={handleExport}
          >
            <Download className="size-4" aria-hidden="true" />
            <span>{exporting ? 'Đang xuất…' : 'Xuất CSV'}</span>
          </Button>
        }
      />
      <p className="-mt-4 text-sm text-muted-foreground">
        Doanh thu, vé bán và combo tính theo ngày xác nhận đơn. Tỷ lệ lấp đầy
        tính theo ngày chiếu. Các ngày đều theo giờ Việt Nam.
      </p>

      {isDateRangeInvalid && (
        <div
          role="alert"
          className="rounded-panel border border-destructive/30 bg-destructive-soft p-4 text-sm text-destructive"
        >
          {!from || !to
            ? 'Chọn đủ ngày bắt đầu và ngày kết thúc.'
            : 'Ngày bắt đầu không được lớn hơn ngày kết thúc.'}
        </div>
      )}

      {exportError && (
        <div
          role="alert"
          className="rounded-panel border border-destructive/30 bg-destructive-soft p-4 text-sm text-destructive"
        >
          {exportError}
        </div>
      )}

      <section className="grid min-w-0 grid-cols-1 items-end gap-4 rounded-panel border border-border bg-card p-5 shadow-panel sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 [&>*]:min-w-0">
        <Field label="Từ ngày">
          {(control) => (
            <Input
              {...control}
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          )}
        </Field>
        <Field label="Đến ngày">
          {(control) => (
            <Input
              {...control}
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          )}
        </Field>
        <Field label="Chu kỳ">
          {(control) => (
            <Select
              {...control}
              value={granularity}
              onChange={(e) =>
                setGranularity(e.target.value as ReportGranularity)
              }
            >
              <option value="day">Theo ngày</option>
              <option value="month">Theo tháng</option>
            </Select>
          )}
        </Field>
        <Field label="Cụm rạp">
          {(control) => (
            <Select
              {...control}
              value={cinemaId}
              onChange={(e) => setCinemaId(e.target.value)}
            >
              <option value="">Tất cả cụm rạp được phép</option>
              {cinemaOptions.map((cinema) => (
                <option key={cinema.cinemaId} value={cinema.cinemaId}>
                  {cinema.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Phim">
          {(control) => (
            <Select
              {...control}
              value={movieId}
              onChange={(e) => setMovieId(e.target.value)}
            >
              <option value="">Tất cả phim</option>
              {movieOptions.map((movie) => (
                <option key={movie.movieId} value={movie.movieId}>
                  {movie.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </section>
      {filters.isError && (
        <p role="alert" className="text-sm text-destructive">
          Không tải được danh sách rạp và phim. Vui lòng tải lại trang.
        </p>
      )}

      {!isDateRangeInvalid && summary.isError ? (
        <div
          role="alert"
          className="rounded-panel border border-destructive/30 bg-destructive-soft p-4 text-sm text-destructive"
        >
          Không thể tải báo cáo. Vui lòng kiểm tra khoảng ngày và thử lại.
        </div>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-panel border border-border bg-card p-4 shadow-panel">
          <p className="text-xs text-muted-foreground">Tổng doanh thu</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {data ? formatPrice(data.kpis.revenueVnd) : '—'}
          </p>
        </div>
        <div className="rounded-panel border border-border bg-card p-4 shadow-panel">
          <p className="text-xs text-muted-foreground">Vé đã bán</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {data ? data.kpis.ticketsSold : '—'}
          </p>
        </div>
        <div className="rounded-panel border border-border bg-card p-4 shadow-panel">
          <p className="text-xs text-muted-foreground">Tỷ lệ lấp đầy</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {data && data.kpis.totalCapacity !== 0
              ? `${data.kpis.occupancyRatePct}%`
              : '—'}
          </p>
          {data?.kpis.totalCapacity !== undefined &&
            data.kpis.occupiedSeats !== undefined && (
              <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                {data.kpis.totalCapacity === 0
                  ? 'Không có suất trong kỳ'
                  : `${data.kpis.occupiedSeats} / ${data.kpis.totalCapacity} chỗ`}
              </p>
            )}
        </div>
        <div className="rounded-panel border border-border bg-card p-4 shadow-panel">
          <p className="text-xs text-muted-foreground">Doanh thu combo</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {data ? formatPrice(data.kpis.comboRevenueVnd) : '—'}
          </p>
        </div>
        <div className="rounded-panel border border-border bg-card p-4 shadow-panel">
          <p className="text-xs text-muted-foreground">Tỷ lệ kèm combo</p>
          <p className="mt-1 font-display text-2xl font-semibold tabular-nums">
            {data ? `${data.kpis.comboAttachRatePct}%` : '—'}
          </p>
        </div>
      </section>

      <section className="rounded-panel border border-border bg-card p-5 shadow-panel">
        <h2 className="font-display text-xl font-semibold">
          Biểu đồ doanh thu theo {granularity === 'month' ? 'tháng' : 'ngày'}
        </h2>
        <div className="mt-4 h-72 w-full">
          {data && data.series.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="period"
                  tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                />
                <Tooltip
                  cursor={{ fill: 'var(--accent)', opacity: 0.5 }}
                  contentStyle={{
                    background: 'var(--card)',
                    borderColor: 'var(--border)',
                    color: 'var(--foreground)',
                  }}
                  formatter={(value) => formatPrice(Number(value ?? 0))}
                />
                <Bar
                  dataKey="revenueVnd"
                  name="Doanh thu"
                  fill="var(--chart-1)"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="comboRevenueVnd"
                  name="Combo"
                  fill="var(--chart-2)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {summary.isPending
                ? 'Đang tải biểu đồ…'
                : 'Chưa có dữ liệu doanh thu trong khoảng thời gian đã chọn.'}
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-panel border border-border bg-card p-5 shadow-panel">
          <h2 className="font-display text-xl font-semibold">Phim nổi bật</h2>
          <ul className="mt-3 divide-y divide-border text-sm">
            {(data?.topMovies ?? []).length === 0 ? (
              <li className="py-4 text-muted-foreground">Chưa có dữ liệu.</li>
            ) : (
              data!.topMovies.map((m) => (
                <li
                  key={m.movieId}
                  className="flex items-center justify-between py-2.5"
                >
                  <span className="font-medium text-foreground">{m.title}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {m.ticketsSold} vé · {formatPrice(m.revenueVnd)}
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className="rounded-panel border border-border bg-card p-5 shadow-panel">
          <h2 className="font-display text-xl font-semibold">
            Cụm rạp nổi bật
          </h2>
          <ul className="mt-3 divide-y divide-border text-sm">
            {(data?.topCinemas ?? []).length === 0 ? (
              <li className="py-4 text-muted-foreground">Chưa có dữ liệu.</li>
            ) : (
              data!.topCinemas.map((c) => (
                <li
                  key={c.cinemaId}
                  className="flex items-center justify-between py-2.5"
                >
                  <span className="font-medium text-foreground">{c.name}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {c.ticketsSold} vé · {formatPrice(c.revenueVnd)}
                  </span>
                </li>
              ))
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}
