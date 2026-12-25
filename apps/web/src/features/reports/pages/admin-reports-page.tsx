import { useEffect, useState } from 'react';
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
import { useReportsSummary } from '../hooks';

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
  const { accessToken, user } = useAuth();
  const [from, setFrom] = useState(thirtyDaysAgoKey);
  const [to, setTo] = useState(todayKey);
  const [granularity, setGranularity] = useState<ReportGranularity>('day');
  const [cinemaId, setCinemaId] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [knownCinemas, setKnownCinemas] = useState<
    Array<{ cinemaId: string; name: string }>
  >([]);
  const userId = user?.id ?? null;
  const isDateRangeInvalid = Boolean(from && to && from > to);

  const summary = useReportsSummary(
    {
      from,
      to,
      granularity,
      cinemaId: cinemaId || undefined,
    },
    { enabled: !isDateRangeInvalid },
  );
  const data = summary.data;
  const allowedCinemaIds = new Set(
    user?.role === 'manager' ? (user.cinemaIds ?? []) : [],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKnownCinemas([]);
  }, [userId]);
  useEffect(() => {
    const topCinemas = data?.topCinemas;
    if (!topCinemas || topCinemas.length === 0) return;
    // Keep previously seen cinemas so filtering to one cinema doesn't drop the rest.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKnownCinemas((previous) => {
      const merged = new Map(
        previous.map((cinema) => [cinema.cinemaId, cinema]),
      );
      let changed = false;
      for (const cinema of topCinemas) {
        if (!merged.has(cinema.cinemaId)) {
          merged.set(cinema.cinemaId, {
            cinemaId: cinema.cinemaId,
            name: cinema.name,
          });
          changed = true;
        }
      }
      return changed ? Array.from(merged.values()) : previous;
    });
  }, [data?.topCinemas]);
  const cinemaSource =
    knownCinemas.length > 0 ? knownCinemas : (data?.topCinemas ?? []);
  const cinemaOptions = cinemaSource.filter(
    (cinema) =>
      allowedCinemaIds.size === 0 || allowedCinemaIds.has(cinema.cinemaId),
  );

  const handleExport = () => {
    setExportError(null);
    setExporting(true);
    void downloadReportsCsv(
      { from, to, cinemaId: cinemaId || undefined },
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
        Số liệu được tính trực tiếp từ PostgreSQL bằng VND nguyên theo múi giờ
        Asia/Ho_Chi_Minh.
      </p>

      {isDateRangeInvalid && (
        <div
          role="alert"
          className="rounded-panel border border-destructive/30 bg-destructive-soft p-4 text-sm text-destructive"
        >
          Ngày bắt đầu không được lớn hơn ngày kết thúc.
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

      <section className="flex flex-col gap-4 rounded-panel border border-border bg-card p-5 shadow-panel md:flex-row md:items-end">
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
      </section>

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
            {data ? `${data.kpis.occupancyRatePct}%` : '—'}
          </p>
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
                <CartesianGrid strokeDasharray="3 3" stroke="#d5e2f0" />
                <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip
                  formatter={(value) => formatPrice(Number(value ?? 0))}
                />
                <Bar
                  dataKey="revenueVnd"
                  name="Doanh thu"
                  fill="#2056ae"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="comboRevenueVnd"
                  name="Combo"
                  fill="#e4c271"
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
