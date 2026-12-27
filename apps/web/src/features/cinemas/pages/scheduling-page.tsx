import { DefaultPrices } from '../admin/default-prices';
import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Plus, Popcorn } from 'lucide-react';
import type { ScheduleItem } from '@skycinema/contracts';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/empty-state';
import { formatPrice, formatDate, formatTime, toDateKey } from '@/lib/format';
import { allOptions } from '../api/scheduling-api';
import { useCinemaAdmin } from '../admin/cinema-admin-layout';
import { ScheduleDialog, type Action } from '../admin/schedule-dialog';

import {
  ticketPrices,
  ticketLabels as seatLabels,
  ticketTypes as types,
} from '@skycinema/contracts';
const statuses = {
  draft: 'Bản nháp',
  on_sale: 'Đang mở bán',
  started: 'Đang chiếu',
  completed: 'Đã kết thúc',
  cancelled: 'Đã hủy',
};
type Timing = { serverNowIso: string; salesCutoffMs: number };
type Transition = {
  status: ScheduleItem['status'];
  label: string;
  disabledReason?: string;
  refreshAt?: number;
};

function nextTransition(
  item: ScheduleItem,
  timing: Timing,
): Transition | undefined {
  const now = Date.parse(timing.serverNowIso);
  const start = Date.parse(item.startsAtIso);
  const end = Date.parse(item.endsAtIso);
  const cutoff = start - timing.salesCutoffMs;
  switch (item.status) {
    case 'draft':
      return {
        status: 'on_sale',
        label: 'Mở bán',
        disabledReason:
          now >= cutoff
            ? 'Đã qua hạn mở bán'
            : Object.keys(item.prices).length === 0
              ? 'Cần quản trị viên đặt giá vé cho suất này'
              : undefined,
        refreshAt: cutoff,
      };
    case 'on_sale':
      if (now >= end)
        return { status: 'completed', label: 'Xác nhận đã chiếu' };
      return {
        status: 'started',
        label: 'Bắt đầu chiếu',
        disabledReason:
          now < start
            ? 'Có thể bắt đầu lúc ' +
              formatTime(start) +
              ' ngày ' +
              formatDate(start)
            : undefined,
        refreshAt: now < cutoff ? cutoff : now < start ? start : end,
      };
    case 'started':
      return {
        status: 'completed',
        label: 'Kết thúc suất',
        disabledReason:
          now < end
            ? 'Có thể kết thúc lúc ' +
              formatTime(end) +
              ' ngày ' +
              formatDate(end)
            : undefined,
        refreshAt: end,
      };
  }
}
const card =
  'flex min-w-0 flex-wrap items-center gap-4 rounded-panel border border-border bg-card p-4 shadow-panel md:p-5';

export default function SchedulingPage() {
  const pathname = useLocation().pathname.toLowerCase().replace(/\/+$/, '');
  return (
    <Management
      key={pathname}
      combos={pathname.endsWith('/combos')}
      pricing={pathname.endsWith('/pricing')}
    />
  );
}

function Management({
  combos,
  pricing,
}: {
  combos: boolean;
  pricing: boolean;
}) {
  const { api, schedule, isAdmin, queryKey } = useCinemaAdmin();
  const title = combos ? 'Combo' : pricing ? 'Giá vé' : 'Suất chiếu';
  const [search, setSearch] = useSearchParams();
  const selected = search.get('cinemaId');
  const date = search.get('date') ?? '';
  const status = search.get('status') ?? '';
  const location = useLocation();
  const pageNumber = Number(search.get('page'));
  const page =
    Number.isSafeInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1;
  function setPage(value: number) {
    const next = new URLSearchParams(search);
    if (value > 1) next.set('page', String(value));
    else next.delete('page');
    setSearch(next);
  }
  const [action, open] = useState<Action>();
  const [incident, setIncident] = useState<ScheduleItem>();
  const [savedSchedule, setSavedSchedule] = useState('');
  const cinemas = useQuery({
    queryKey: [...queryKey, 'choices'],
    queryFn: () => allOptions(api.listCinemas),
  });
  const cinema = selected
    ? cinemas.data?.find((item) => item.id === selected)
    : cinemas.data?.[0];
  const cinemaId = cinema?.id ?? '';
  const invalidSelection = !!selected && !!cinemas.data && !cinema;
  function updateFilters(changes: Record<string, string>) {
    setSavedSchedule('');
    const next = new URLSearchParams(search);
    if (cinemaId) next.set('cinemaId', cinemaId);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete('page');
    // Keep consecutive edits to the controlled filters in sync with the navigation links.
    setSearch(next, {
      replace: true,
      preventScrollReset: true,
      flushSync: true,
    });
  }
  const params = new URLSearchParams({
    cinemaId,
    page: String(page),
    pageSize: '10',
  });
  if (!combos && date) params.set('date', date);
  if (!combos && status) params.set('status', status);
  const listing = useQuery({
    queryKey: [...queryKey, combos ? 'combos' : 'schedule', params.toString()],
    queryFn: async () =>
      combos ? schedule.combos(params) : schedule.list(params),
    // Refresh at the next action boundary using server time, even on a skewed device clock.
    refetchInterval: ({ state }) => {
      const result = state.data;
      if (!result || !('serverNowIso' in result) || state.error) return false;
      const now = Date.parse(result.serverNowIso);
      const times = result.data
        .map((item) => nextTransition(item, result)?.refreshAt)
        .filter((time): time is number => time !== undefined && time > now);
      if (!times.length) return false;
      return Math.min(
        86400000,
        Math.max(
          500,
          Math.min(...times) - now - (Date.now() - state.dataUpdatedAt) + 100,
        ),
      );
    },
    enabled: !!cinemaId,
    retry: false,
  });
  const error = cinemas.error || listing.error;
  const count = listing.data?.pagination.total ?? 0;
  useEffect(() => {
    const anchor = location.hash.slice(1);
    if (listing.data && anchor.startsWith('show-'))
      document.getElementById(anchor)?.scrollIntoView({ block: 'center' });
  }, [location.hash, listing.data]);
  return (
    <div className="grid min-w-0 gap-5">
      <title>{title + ' · SkyCinema'}</title>
      <AdminPageHeader
        title={title}
        sampleData={false}
        actions={
          !pricing && (
            <Button
              disabled={!cinemaId || (!combos && !cinema?.isActive)}
              onClick={() =>
                open(combos ? { kind: 'combos' } : { kind: 'showtimes' })
              }
            >
              <Plus aria-hidden />
              {combos ? 'Thêm combo' : 'Tạo suất chiếu'}
            </Button>
          )
        }
      />
      <div className="grid min-w-0 gap-3 rounded-panel border border-border bg-card p-4 text-sm font-semibold md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_auto]">
        <label className="grid min-w-0 gap-1.5">
          Cụm rạp
          <Select
            value={cinemaId}
            onChange={(e) => updateFilters({ cinemaId: e.target.value })}
          >
            {invalidSelection && (
              <option value="" disabled>
                Chọn rạp khác
              </option>
            )}
            {cinemas.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {!c.isActive ? ' · Ngừng hoạt động' : ''}
              </option>
            ))}
          </Select>
        </label>
        {!combos && (
          <>
            <label className="grid min-w-0 gap-1.5">
              Ngày chiếu
              <Input
                type="date"
                value={date}
                onChange={(e) => updateFilters({ date: e.target.value })}
              />
            </label>
            <label className="grid min-w-0 gap-1.5">
              Trạng thái
              <Select
                value={status}
                onChange={(e) => updateFilters({ status: e.target.value })}
              >
                <option value="">Tất cả</option>
                <option value="overdue">Quá giờ cần đối soát</option>
                {Object.entries(statuses).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <Button
              variant="link"
              className="min-h-11 self-end"
              onClick={() => updateFilters({ date: '', status: '' })}
            >
              Xóa lọc
            </Button>
          </>
        )}
      </div>
      {pricing && cinema && <DefaultPrices key={cinemaId} cinema={cinema} />}
      {error ? (
        <EmptyState
          variant="error"
          title={error.message}
          action={
            <Button
              onClick={() => {
                if (cinemas.error) void cinemas.refetch();
                else void listing.refetch();
              }}
            >
              Thử lại
            </Button>
          }
        />
      ) : cinemas.isPending ? (
        <p role="status">Đang tải rạp…</p>
      ) : invalidSelection ? (
        <EmptyState title="Rạp không tồn tại hoặc ngoài phạm vi quản lý" />
      ) : !cinemaId ? (
        <EmptyState title="Chưa có rạp trong phạm vi quản lý" />
      ) : listing.isPending ? (
        <p role="status">Đang tải dữ liệu…</p>
      ) : !listing.data?.data.length ? (
        <EmptyState
          title={combos ? 'Chưa có combo' : 'Không có suất chiếu phù hợp'}
          action={
            page > 1 ? (
              <Button onClick={() => setPage(1)}>Về trang đầu</Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {count} {combos ? 'combo' : 'suất chiếu'}
            {!combos && ' · Giờ Việt Nam'}
            {!action && savedSchedule && (
              <span role="status" className="font-semibold text-primary">
                {' '}
                · {savedSchedule}
              </span>
            )}
          </p>
          <div className="grid min-w-0 gap-3">
            {listing.data.data.map((item) => {
              if ('code' in item)
                return (
                  <article key={item.id} className={card}>
                    <Popcorn aria-hidden className="text-primary" />
                    <div className="min-w-0 flex-1 wrap-anywhere">
                      <p className="text-xs text-muted-foreground">
                        {item.code}
                      </p>
                      <h2 className="font-semibold">{item.name}</h2>
                      <p className="text-sm text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                    <Badge tone={item.isActive ? 'active' : 'inactive'}>
                      {item.isActive ? 'Đang bán' : 'Ngừng bán'}
                    </Badge>
                    <strong>{formatPrice(item.priceVnd)}</strong>
                    <Button
                      variant="secondary"
                      onClick={() => open({ kind: 'combos', item })}
                    >
                      Sửa combo
                    </Button>
                  </article>
                );
              const transition =
                listing.data && 'serverNowIso' in listing.data
                  ? nextTransition(item, listing.data)
                  : undefined;
              const draft = item.status === 'draft';
              return (
                <article id={'show-' + item.id} className={card} key={item.id}>
                  <div className="grid gap-1 text-sm">
                    <strong className="flex items-center gap-2 text-base text-primary">
                      <CalendarClock aria-hidden className="size-4" />
                      {formatTime(item.startsAtIso)} –{' '}
                      {formatTime(item.endsAtIso)}
                      {toDateKey(item.startsAtIso) !==
                        toDateKey(item.endsAtIso) && (
                        <span className="text-xs">
                          ({formatDate(item.endsAtIso)})
                        </span>
                      )}
                    </strong>
                    {formatDate(item.startsAtIso)}
                  </div>
                  <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
                    <Badge
                      tone={
                        draft
                          ? 'draft'
                          : item.status === 'on_sale'
                            ? 'active'
                            : 'neutral'
                      }
                    >
                      {statuses[item.status]}
                    </Badge>
                    <h2 className="mt-1 font-semibold">{item.movieTitle}</h2>
                    {item.cancellationReason && (
                      <p className="text-sm text-destructive">
                        Lý do hủy: {item.cancellationReason}
                      </p>
                    )}
                    <p className="text-sm text-muted-foreground">
                      <Link
                        className="inline-flex min-h-11 min-w-11 max-w-full items-center align-middle underline underline-offset-4 hover:text-primary"
                        aria-label={'Sơ đồ ghế ' + item.roomName}
                        state={{
                          schedulePath: pricing
                            ? '/admin/pricing'
                            : '/admin/showtimes',
                          search: location.search,
                          showId: item.id,
                        }}
                        to={
                          '/admin/rooms/' +
                          item.roomId +
                          '/seats?cinemaId=' +
                          item.cinemaId
                        }
                      >
                        {item.roomName}
                      </Link>{' '}
                      · {item.format}
                      {item.capacityAtSale
                        ? ' · ' + item.capacityAtSale + ' chỗ'
                        : ''}
                    </p>
                  </div>
                  <dl className="grid gap-1 text-sm">
                    {types.map((type) => (
                      <div key={type} className="flex justify-between gap-5">
                        <dt className="text-muted-foreground">
                          {seatLabels[type]}
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {ticketPrices(item.prices)[type] === undefined
                            ? '—'
                            : formatPrice(ticketPrices(item.prices)[type]!)}
                        </dd>
                      </div>
                    ))}
                    {item.prices.vip !== undefined &&
                      item.prices.vip !== item.prices.standard && (
                        <div className="flex justify-between gap-5">
                          <dt>VIP (giá cũ)</dt>
                          <dd>{formatPrice(item.prices.vip)}</dd>
                        </div>
                      )}
                  </dl>
                  <div className="flex flex-wrap items-center gap-2">
                    {!pricing &&
                      ['on_sale', 'started'].includes(item.status) && (
                        <Button
                          variant="danger"
                          onClick={() => setIncident(item)}
                        >
                          Hủy do sự cố
                        </Button>
                      )}
                    {!pricing && draft && (
                      <Button
                        variant="secondary"
                        onClick={() => open({ kind: 'showtimes', item })}
                      >
                        Sửa lịch
                      </Button>
                    )}
                    {draft && isAdmin && (
                      <Button
                        variant="secondary"
                        onClick={() => open({ kind: 'prices', item })}
                      >
                        Đặt giá
                      </Button>
                    )}
                    {!pricing &&
                      item.status === 'on_sale' &&
                      !item.onlineBookingClosed && (
                        <Button variant="secondary" asChild>
                          <Link to={'/showtimes/' + item.id + '/seats'}>
                            Xem ghế
                          </Link>
                        </Button>
                      )}
                    {!pricing && transition && (
                      <div className="grid max-w-48 gap-1">
                        <Button
                          disabled={!!transition.disabledReason}
                          aria-describedby={
                            transition.disabledReason
                              ? 'when-' + item.id
                              : undefined
                          }
                          onClick={() =>
                            open({
                              kind: 'transition',
                              item,
                              status: transition.status,
                              label: transition.label,
                            })
                          }
                        >
                          {transition.label}
                        </Button>
                        {transition.disabledReason && (
                          <span
                            id={'when-' + item.id}
                            className="text-center text-xs text-muted-foreground"
                          >
                            {transition.disabledReason}
                          </span>
                        )}
                      </div>
                    )}
                    {!pricing && draft && (
                      <Button
                        variant="link"
                        className="min-h-11"
                        onClick={() =>
                          open({
                            kind: 'transition',
                            item,
                            status: 'cancelled',
                            label: 'Hủy bản nháp',
                          })
                        }
                      >
                        Hủy bản nháp
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination
            page={page}
            pageCount={Math.ceil(count / 10)}
            onPageChange={setPage}
          />
        </>
      )}
      {action && cinemaId && (
        <ScheduleDialog
          action={action}
          cinemaId={cinemaId}
          selectedDate={date}
          close={(day) => {
            if (day) {
              updateFilters({ date: day, status: '' });
              setSavedSchedule(
                action.item ? 'Đã cập nhật lịch chiếu' : 'Đã tạo suất nháp',
              );
            } else setSavedSchedule('');
            open(undefined);
          }}
        />
      )}
      {incident && (
        <CancelShowtimeDialog
          item={incident}
          close={() => setIncident(undefined)}
        />
      )}
    </div>
  );
}
import { CancelShowtimeDialog } from '../admin/cancel-showtime-dialog';
