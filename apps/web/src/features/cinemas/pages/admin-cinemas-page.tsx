import {
  cinemaParamsSchema,
  cinemasListQuerySchema,
  type Cinema,
  type CinemaRoom,
} from '@skycinema/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AdminPageHeader } from '../../../components/admin/admin-page-header';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Pagination } from '../../../components/ui/pagination';
import { Skeleton, SkeletonGroup } from '../../../components/ui/skeleton';
import { Table } from '../../../components/ui/table';
import { useToast } from '../../../components/ui/toast-context';
import {
  CinemaFormDrawer,
  type CinemaFormInput,
} from '../admin/cinema-form-drawer';
import { useCinemaAdmin } from '../admin/cinema-admin-layout';
import { CinemaAdminError } from '../api/cinemas-api';

type CinemaRecord = Cinema | CinemaRoom;
type CollectionPage = {
  data: CinemaRecord[];
  pagination: { page: number; pageSize: number; total: number };
};

function managementLink(record: CinemaRecord) {
  return 'cinemaId' in record
    ? {
        label: 'Sơ đồ ghế',
        href: `/admin/rooms/${record.id}/seats?cinemaId=${record.cinemaId}`,
      }
    : { label: 'Phòng chiếu', href: `/admin/cinemas/${record.id}/rooms` };
}

function Status({ active }: { active: boolean }) {
  return (
    <Badge tone={active ? 'active' : 'inactive'}>
      {active ? 'Đang hoạt động' : 'Ngừng hoạt động'}
    </Badge>
  );
}

function RecordActions({
  record,
  onEdit,
}: {
  record: CinemaRecord;
  onEdit: () => void;
}) {
  const { isAdmin } = useCinemaAdmin();
  const destination = managementLink(record);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {isAdmin && (
        <Button
          type="button"
          variant="link"
          className="min-h-11"
          onClick={onEdit}
        >
          Sửa<span className="sr-only"> {record.name}</span>
        </Button>
      )}
      <Button asChild variant="link" className="min-h-11">
        <Link to={destination.href}>
          {destination.label}
          {isAdmin && 'cinemaId' in record && (
            <span aria-hidden> · Sức chứa và bảo trì</span>
          )}
          <span className="sr-only"> {record.name}</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      </Button>
    </div>
  );
}

function Records({
  rows,
  onEdit,
  roomMode,
}: {
  rows: CinemaRecord[];
  onEdit: (record: CinemaRecord) => void;
  roomMode: boolean;
}) {
  return (
    <>
      <ul
        aria-label={roomMode ? 'Danh sách phòng chiếu' : 'Danh sách rạp'}
        className="divide-y divide-border md:hidden"
      >
        {rows.map((record) => (
          <li key={record.id} className="grid gap-2 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <span className="min-w-0 font-semibold break-words">
                {record.name}
              </span>
              <Status active={record.isActive} />
            </div>
            <p className="text-sm break-words text-muted-foreground">
              {record.code}
            </p>
            {'address' in record && (
              <p className="text-sm break-words text-muted-foreground">
                {record.address}
              </p>
            )}
            <RecordActions record={record} onEdit={() => onEdit(record)} />
          </li>
        ))}
      </ul>
      <Table wrapperClassName="hidden border-0 rounded-none md:block">
        <thead>
          <tr>
            <th scope="col">Mã</th>
            <th scope="col">{roomMode ? 'Tên phòng' : 'Tên rạp'}</th>
            {!roomMode && <th scope="col">Địa chỉ</th>}
            <th scope="col">Trạng thái</th>
            <th scope="col">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((record) => (
            <tr key={record.id}>
              <td className="max-w-48 break-words tabular-nums">
                {record.code}
              </td>
              <th scope="row" className="max-w-56 break-words">
                {record.name}
              </th>
              {'address' in record && (
                <td className="max-w-72 break-words text-muted-foreground">
                  {record.address}
                </td>
              )}
              <td>
                <Status active={record.isActive} />
              </td>
              <td>
                <RecordActions record={record} onEdit={() => onEdit(record)} />
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}

export default function AdminCinemasPage() {
  const { cinemaId } = useParams();
  const [params] = useSearchParams();
  const parsedPage = cinemasListQuerySchema.safeParse({
    page: params.get('page') ?? undefined,
  });
  const page = parsedPage.success ? parsedPage.data.page : 1;
  const roomMode = cinemaId !== undefined;
  const validCinema =
    !roomMode || cinemaParamsSchema.safeParse({ cinemaId }).success;
  const { api, isAdmin, queryKey } = useCinemaAdmin();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const entity = roomMode ? 'phòng' : 'rạp';
  const [drawer, setDrawer] = useState({
    open: false,
    record: null as CinemaRecord | null,
    key: 0,
  });

  const cinema = useQuery({
    queryKey: [...queryKey, 'cinema', cinemaId],
    queryFn: () => api.getCinema(cinemaId ?? ''),
    enabled: roomMode && validCinema,
    retry: false,
  });
  const listing = useQuery<CollectionPage>({
    queryKey: [...queryKey, roomMode ? 'rooms' : 'rạp', cinemaId, page],
    queryFn: () =>
      cinemaId ? api.listRooms(cinemaId, page) : api.listCinemas(page),
    enabled: validCinema,
    retry: false,
  });

  const listError = cinema.error ?? listing.error;
  const loading = listing.isPending || (roomMode && cinema.isPending);
  const missing =
    !validCinema ||
    (listError instanceof CinemaAdminError && listError.status === 404);
  const data = listing.data;
  const pageCount = data
    ? Math.max(1, Math.ceil(data.pagination.total / data.pagination.pageSize))
    : 1;
  const heading = cinema.data
    ? `Phòng chiếu · ${cinema.data.name}`
    : roomMode
      ? 'Phòng chiếu'
      : 'Rạp';
  const roomsBack = (
    <Button asChild variant="secondary">
      <Link to="/admin/cinemas">
        <ArrowLeft aria-hidden="true" />
        Danh sách rạp
      </Link>
    </Button>
  );

  function showDrawer(record: CinemaRecord | null) {
    setDrawer((current) => ({ open: true, record, key: current.key + 1 }));
  }

  async function save(input: CinemaFormInput) {
    if ('address' in input) await api.saveCinema(input, drawer.record?.id);
    else if (cinemaId) await api.saveRoom(cinemaId, input, drawer.record?.id);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ['cinemas'] }),
      queryClient.invalidateQueries({ queryKey: ['showtimes'] }),
      queryClient.invalidateQueries({ queryKey: ['movies'] }),
    ]);
    toast({
      variant: 'success',
      title: drawer.record ? `Đã cập nhật ${entity}` : `Đã thêm ${entity}`,
    });
  }

  let content: ReactNode;
  if (missing) {
    content = <EmptyState variant="not-found" title="Không tìm thấy rạp" />;
  } else if (listError) {
    content = (
      <EmptyState
        variant="error"
        title={`Chưa tải được danh sách ${entity}`}
        description={
          listError instanceof CinemaAdminError
            ? listError.message
            : 'Kết nối đang gián đoạn. Bạn có thể thử lại.'
        }
        action={
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              void listing.refetch();
              if (roomMode) void cinema.refetch();
            }}
          >
            Thử lại
          </Button>
        }
      />
    );
  } else if (loading) {
    content = (
      <SkeletonGroup
        label={`Đang tải danh sách ${entity}`}
        className="grid gap-3 p-4"
      >
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </SkeletonGroup>
    );
  } else if (!data?.data.length) {
    content = (
      <EmptyState
        title={
          page > pageCount
            ? 'Không có dữ liệu ở trang này'
            : `Chưa có ${entity}`
        }
        action={
          page > pageCount ? (
            <Button asChild variant="secondary">
              <Link to="?page=1">Về trang đầu</Link>
            </Button>
          ) : undefined
        }
      />
    );
  } else {
    content = (
      <Records rows={data.data} onEdit={showDrawer} roomMode={roomMode} />
    );
  }

  return (
    <div className="grid min-w-0 gap-6">
      <title>{heading + ' · SkyCinema'}</title>
      {roomMode && (
        <div className="flex flex-wrap gap-2">
          {roomsBack}
          {cinema.data && (
            <Button asChild variant="secondary">
              <Link to={'/admin/showtimes?cinemaId=' + cinema.data.id}>
                Lịch chiếu của rạp
              </Link>
            </Button>
          )}
        </div>
      )}
      <AdminPageHeader
        title={heading}
        sampleData={false}
        actions={
          isAdmin && (
            <Button
              type="button"
              onClick={() => showDrawer(null)}
              disabled={roomMode && !cinema.data}
            >
              <Plus aria-hidden="true" />
              Thêm {entity}
            </Button>
          )
        }
      />
      <div className="min-w-0 overflow-hidden rounded-panel border border-border bg-card shadow-panel">
        {content}
      </div>
      {data && page <= pageCount && (
        <Pagination
          page={page}
          pageCount={pageCount}
          hrefFor={(target) => `?page=${target}`}
        />
      )}
      <CinemaFormDrawer
        key={drawer.key}
        open={drawer.open}
        record={drawer.record}
        roomMode={roomMode}
        onClose={() => setDrawer((value) => ({ ...value, open: false }))}
        onSave={save}
      />
    </div>
  );
}
