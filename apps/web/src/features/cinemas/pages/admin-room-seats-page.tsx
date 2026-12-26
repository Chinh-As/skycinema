import {
  cinemaRoomParamsSchema,
  type CinemaRoomSeats,
  type PhysicalSeat,
} from '@skycinema/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { SeatEditor } from '../admin/seat-editor';
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { AdminPageHeader } from '../../../components/admin/admin-page-header';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '../../../components/ui/skeleton';
import { cn } from '../../../lib/utils';
import { useCinemaAdmin } from '../admin/cinema-admin-layout';
import { CinemaAdminError } from '../api/cinemas-api';

const seatTypes = {
  standard: {
    label: 'Ghế thường',
    colors: 'border-field bg-card text-foreground',
  },
  vip: {
    label: 'Ghế VIP',
    colors: 'border-highlight bg-accent text-accent-foreground',
  },
  couple: { label: 'Ghế đôi', colors: 'border-field bg-muted text-foreground' },
} satisfies Record<PhysicalSeat['type'], { label: string; colors: string }>;

function PhysicalSeatMap({ data }: { data: CinemaRoomSeats }) {
  const columnCount = Math.max(1, ...data.seats.map((seat) => seat.col));

  return (
    <section
      aria-label="Bố trí ghế vật lý"
      className="grid min-w-0 gap-5 p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl">Sơ đồ phòng</h2>
        <div className="flex flex-wrap gap-2">
          <Badge tone="highlight">Sức chứa {data.capacity} chỗ</Badge>
          {data.sellableCapacity < data.capacity && (
            <Badge>Mở bán được {data.sellableCapacity} chỗ</Badge>
          )}
        </div>
      </div>
      <ul aria-label="Loại ghế" className="flex flex-wrap gap-3">
        {Object.values(seatTypes).map((type) => (
          <li key={type.label} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden="true"
              className={cn('size-4 rounded border', type.colors)}
            />
            {type.label}
          </li>
        ))}
      </ul>
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="region"
        aria-label="Sơ đồ vị trí ghế"
        className="overflow-x-auto rounded-panel border border-border bg-muted/40 p-2 [--seat-width:4.25rem] sm:p-4 sm:[--seat-width:5rem]"
      >
        <div className="mx-auto w-max space-y-4">
          <p className="rounded-control border border-border bg-card py-2 text-center text-sm font-semibold">
            Màn hình
          </p>
          {data.rows.map((row) => (
            <div className="flex items-center gap-2" key={row}>
              <span className="w-5 text-sm font-semibold" aria-hidden="true">
                {row}
              </span>
              <ul
                aria-label={`Hàng ${row}`}
                className="grid gap-2"
                style={{
                  gridTemplateColumns: `repeat(${columnCount}, var(--seat-width))`,
                }}
              >
                {data.seats
                  .filter((seat) => seat.row === row)
                  .map((seat) => (
                    <li
                      key={seat.id}
                      style={{ gridColumnStart: seat.col }}
                      className={cn(
                        'grid min-h-12 place-content-center rounded-control border px-1 text-center text-xs font-semibold tabular-nums wrap-anywhere',
                        seat.isAvailable
                          ? seatTypes[seat.type].colors
                          : 'border-destructive bg-card text-destructive',
                      )}
                    >
                      <span>{seat.code}</span>
                      <span className="text-[11px] font-normal">
                        {seatTypes[seat.type].label}
                      </span>
                      {!seat.isAvailable && <span>Bảo trì</span>}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function AdminRoomSeatsPage() {
  const { roomId } = useParams();
  const [params] = useSearchParams();
  const { api, queryKey, isAdmin } = useCinemaAdmin();
  const [draft, edit] = useState<CinemaRoomSeats>();
  const client = useQueryClient();
  const cinemaId = params.get('cinemaId');
  const ids = cinemaRoomParamsSchema.safeParse({ cinemaId, roomId });
  const key = [...queryKey, 'room-seats', cinemaId, roomId];
  const editing = draft?.roomId === roomId && draft?.cinemaId === cinemaId;
  const query = useQuery({
    queryKey: key,
    refetchOnWindowFocus: !editing,
    queryFn: async () => {
      if (!ids.success)
        throw new CinemaAdminError('Không tìm thấy phòng chiếu', 404);
      const [room, layout] = await Promise.all([
        api.getRoom(ids.data.cinemaId, ids.data.roomId),
        api.getSeats(ids.data.cinemaId, ids.data.roomId),
      ]);
      return { room, layout };
    },
    enabled: ids.success,
    retry: false,
  });

  const heading = query.data
    ? `Sơ đồ ghế · ${query.data.room.name}`
    : 'Sơ đồ ghế';
  const { state } = useLocation();
  const source = state?.schedulePath;
  const fromSchedule =
    source === '/admin/showtimes' || source === '/admin/pricing';
  const back = fromSchedule
    ? { pathname: source, search: state.search, hash: '#show-' + state.showId }
    : ids.success
      ? `/admin/cinemas/${ids.data.cinemaId}/rooms`
      : '/admin/cinemas';
  const missing =
    !ids.success ||
    (query.error instanceof CinemaAdminError && query.error.status === 404);

  return (
    <div className="grid min-w-0 gap-6">
      <title>{heading + ' · SkyCinema'}</title>
      <div>
        <Button asChild variant="secondary">
          <Link to={back} replace={fromSchedule}>
            <ArrowLeft aria-hidden="true" />
            {fromSchedule
              ? source === '/admin/pricing'
                ? 'Quay lại giá vé'
                : 'Quay lại suất chiếu'
              : ids.success
                ? 'Danh sách phòng'
                : 'Danh sách rạp'}
          </Link>
        </Button>
      </div>
      <AdminPageHeader
        title={heading}
        sampleData={false}
        actions={
          isAdmin &&
          query.data &&
          !editing && (
            <Button onClick={() => edit(query.data.layout)}>
              {query.data.layout.maintenanceOnly || query.data.layout.locked
                ? 'Sửa sức chứa và trạng thái ghế'
                : query.data.layout.seats.length
                  ? 'Chỉnh sửa sơ đồ'
                  : 'Tạo sơ đồ ghế'}
            </Button>
          )
        }
      />
      {isAdmin && !editing && query.data?.layout.maintenanceOnly && (
        <p className="text-sm text-muted-foreground">
          Thay đổi sơ đồ không ảnh hưởng đến vé và sức chứa của các suất đã kết
          thúc.
        </p>
      )}
      {isAdmin && !editing && query.data?.layout.locked && (
        <p className="text-sm text-muted-foreground">
          Sơ đồ đã khóa các ghế đang được giữ hoặc đã bán. Các thay đổi áp dụng
          cho mọi suất sắp chiếu của phòng.
        </p>
      )}
      <div className="min-w-0 rounded-panel border border-border bg-card shadow-panel">
        {isAdmin && editing && draft ? (
          <SeatEditor
            key={draft.roomId}
            layout={draft}
            close={(saved) => {
              if (saved && query.data) {
                client.setQueryData(key, { ...query.data, layout: saved });
                void client.invalidateQueries({ queryKey });
              } else void query.refetch();
              edit(undefined);
            }}
          />
        ) : missing ? (
          <EmptyState
            variant="not-found"
            title="Không tìm thấy phòng chiếu"
            description="Chọn một phòng từ danh sách của rạp."
          />
        ) : query.isError ? (
          <EmptyState
            variant="error"
            title="Chưa tải được sơ đồ ghế"
            description={
              query.error instanceof CinemaAdminError
                ? query.error.message
                : 'Kết nối đang gián đoạn. Bạn có thể thử lại.'
            }
            action={
              <Button
                type="button"
                variant="secondary"
                onClick={() => void query.refetch()}
              >
                Thử lại
              </Button>
            }
          />
        ) : query.isPending ? (
          <SkeletonGroup label="Đang tải sơ đồ ghế" className="p-4 sm:p-6">
            <Skeleton className="h-48" />
          </SkeletonGroup>
        ) : query.data.layout.seats.length === 0 ? (
          <EmptyState
            title="Phòng chưa có ghế"
            description="Sức chứa hiện tại là 0 chỗ."
          />
        ) : (
          <PhysicalSeatMap data={query.data.layout} />
        )}
      </div>
    </div>
  );
}
