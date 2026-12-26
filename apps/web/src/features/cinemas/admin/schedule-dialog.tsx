import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CinemaCombo, ScheduleItem } from '@skycinema/contracts';
import { MAX_CINEMA_UNIT_PRICE } from '@skycinema/contracts';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { normalizeSearchText } from '@/lib/text';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast-context';
import { formatDate, formatTime, toDateKey } from '@/lib/format';
import { useCinemaAdmin } from './cinema-admin-layout';
import { allOptions } from '../api/scheduling-api';

import {
  ticketPrices,
  ticketLabels as seatLabels,
  ticketTypes as types,
} from '@skycinema/contracts';
export type Action =
  | { kind: 'showtimes'; item?: ScheduleItem }
  | { kind: 'prices'; item: ScheduleItem }
  | { kind: 'combos'; item?: CinemaCombo }
  | {
      kind: 'transition';
      item: ScheduleItem;
      status: ScheduleItem['status'];
      label: string;
    };

const amount = {
  type: 'number',
  min: 0,
  max: MAX_CINEMA_UNIT_PRICE,
  step: 1,
  required: true,
} as const;

export function ScheduleDialog({
  action,
  cinemaId,
  close,
  selectedDate,
}: {
  action: Action;
  cinemaId: string;
  selectedDate: string;
  close: (day?: string) => void;
}) {
  const { api, schedule, queryKey } = useCinemaAdmin();
  const client = useQueryClient();
  const { toast } = useToast();
  const film = useQuery({
    queryKey: [...queryKey, 'films'],
    queryFn: schedule.films,
    refetchOnMount: 'always',
    enabled: action.kind === 'showtimes',
  });
  const rooms = useQuery({
    queryKey: [...queryKey, 'options', cinemaId],
    queryFn: () => allOptions((page) => api.listRooms(cinemaId, page)),
    enabled: action.kind === 'showtimes',
  });
  const show = action.kind === 'showtimes' ? action.item : undefined;
  const combo = action.kind === 'combos' ? action.item : undefined;
  const [movieId, chooseMovie] = useState(show?.movieId ?? '');
  const [keyword, filterFilms] = useState('');
  const [importedOnly, filterImported] = useState(false);
  const matches = film.data?.filter(
    (m) =>
      (!importedOnly || m.tmdbId != null) &&
      normalizeSearchText(m.title).includes(
        normalizeSearchText(keyword.trim()),
      ),
  );
  const [start, setStart] = useState(
    show
      ? toDateKey(show.startsAtIso) + 'T' + formatTime(show.startsAtIso)
      : selectedDate
        ? selectedDate + 'T19:00'
        : '',
  );
  const selectedFilm = film.data?.find((movie) => movie.id === movieId);
  const duration = selectedFilm?.durationMinutes;
  const beforeRelease =
    !!selectedFilm && !!start && start.slice(0, 10) < selectedFilm.releaseDate;
  const startTime = Date.parse(start + '+07:00');
  const endTime =
    duration && Number.isFinite(startTime)
      ? startTime + duration * 60000
      : undefined;
  const title =
    action.kind === 'transition'
      ? action.label
      : action.kind === 'prices'
        ? 'Thiết lập giá vé'
        : action.kind === 'combos'
          ? combo
            ? 'Sửa combo'
            : 'Thêm combo'
          : show
            ? 'Sửa suất chiếu'
            : 'Tạo suất chiếu';
  const mutation = useMutation({
    mutationFn: (body: object) =>
      schedule.save(
        action.kind === 'transition' ? 'showtimes' : action.kind,
        body,
        action.item?.id,
      ),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey }),
        ...(action.kind === 'combos'
          ? [
              client.invalidateQueries({
                queryKey: ['checkout-combos', cinemaId],
              }),
            ]
          : [
              client.invalidateQueries({ queryKey: ['showtimes'] }),
              client.invalidateQueries({ queryKey: ['movies'] }),
            ]),
      ]);
      if (action.kind !== 'showtimes')
        toast({ title: 'Đã lưu thay đổi', variant: 'success' });
      close(action.kind === 'showtimes' ? start.slice(0, 10) : undefined);
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    switch (action.kind) {
      case 'showtimes':
        mutation.mutate({
          movieId,
          roomId: form.get('roomId'),
          format: form.get('format'),
          startsAtIso: new Date(startTime).toISOString(),
        });
        break;
      case 'prices':
        mutation.mutate(
          Object.fromEntries(types.map((key) => [key, Number(form.get(key))])),
        );
        break;
      case 'combos':
        mutation.mutate({
          ...(combo ? {} : { cinemaId }),
          code: form.get('code'),
          name: form.get('name'),
          description: form.get('description'),
          priceVnd: Number(form.get('priceVnd')),
          isActive: form.has('active'),
        });
        break;
      case 'transition':
        mutation.mutate({ status: action.status });
    }
  }
  const loading =
    action.kind === 'showtimes' && (rooms.isPending || film.isPending);
  const error = action.kind === 'showtimes' && (rooms.error || film.error);
  return (
    <Dialog
      open
      title={title}
      onClose={close}
      dismissible={!mutation.isPending}
    >
      <form
        className="grid gap-4 text-sm [&_label]:grid [&_label]:gap-1.5 [&_label]:font-semibold"
        onSubmit={submit}
      >
        {loading ? (
          <p role="status">Đang tải phim và phòng…</p>
        ) : error ? (
          <p role="alert">{error.message}</p>
        ) : action.kind === 'showtimes' ? (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1">
                Tìm theo tên
                <Input
                  type="search"
                  placeholder="Nhập tên phim không dấu"
                  value={keyword}
                  onChange={(e) => filterFilms(e.target.value)}
                />
              </label>
              <Button
                type="button"
                variant="secondary"
                disabled={film.isFetching}
                onClick={() => void film.refetch()}
              >
                Làm mới
              </Button>
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={importedOnly}
                onChange={(e) => filterImported(e.target.checked)}
              />
              Chỉ nguồn TMDB
            </label>
            {!film.data?.length ? (
              <p role="status">
                Chưa có phim đang hoạt động. Hãy kích hoạt phim trong mục quản
                lý phim rồi làm mới.
              </p>
            ) : (
              !matches?.length && (
                <p role="status">Không tìm thấy phim phù hợp.</p>
              )
            )}
            <label>
              Phim
              <Select
                required
                value={movieId}
                onChange={(e) => chooseMovie(e.target.value)}
              >
                <option value="">Chọn phim</option>
                {selectedFilm && !matches?.includes(selectedFilm) && (
                  <option value={selectedFilm.id}>
                    {selectedFilm.title} (đã chọn)
                  </option>
                )}
                {matches?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} · {m.durationMinutes} phút ·{' '}
                    {m.releaseDate.slice(0, 4)}
                    {m.tmdbId ? ' · TMDB' : ''}
                    {m.status === 'draft' ? ' · Nháp' : ''}
                  </option>
                ))}
              </Select>
            </label>
            {selectedFilm?.status === 'draft' && (
              <p role="status" className="text-sm">
                Phim TMDB đang ở bản nháp. Bạn có thể xếp lịch và đặt giá. Cần
                kích hoạt phim trước khi mở bán.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                Phòng chiếu
                <Select
                  name="roomId"
                  required
                  defaultValue={show?.roomId ?? ''}
                >
                  <option value="">Chọn phòng</option>
                  {rooms.data
                    ?.filter((r) => r.isActive)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </Select>
              </label>
              <label>
                Định dạng
                <Select name="format" defaultValue={show?.format}>
                  {['2D', '3D', 'IMAX'].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Select>
              </label>
            </div>
            <label>
              Giờ bắt đầu (Việt Nam)
              <Input
                type="datetime-local"
                min={
                  selectedFilm ? selectedFilm.releaseDate + 'T00:00' : undefined
                }
                required
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            {selectedFilm && (
              <p
                role={beforeRelease ? 'alert' : undefined}
                className={
                  beforeRelease ? 'text-destructive' : 'text-muted-foreground'
                }
              >
                {beforeRelease
                  ? 'Chọn ngày chiếu từ '
                  : 'Phim khởi chiếu ngày '}
                {formatDate(selectedFilm.releaseDate)}
                {beforeRelease ? ' trở đi.' : ''}
              </p>
            )}
            <p className="text-muted-foreground">
              {endTime !== undefined
                ? 'Kết thúc lúc ' +
                  formatTime(endTime) +
                  ' ngày ' +
                  formatDate(endTime) +
                  '.'
                : 'Suất mới sẽ dùng giá mặc định của rạp nếu đã thiết lập.'}
            </p>
          </>
        ) : action.kind === 'prices' ? (
          <>
            <p>
              {action.item.movieTitle} · {action.item.roomName}
            </p>
            {types.map((key) => (
              <label key={key}>
                {seatLabels[key]} (VND)
                <Input
                  {...amount}
                  min={1}
                  name={key}
                  defaultValue={ticketPrices(action.item.prices)[key]}
                />
              </label>
            ))}
          </>
        ) : action.kind === 'combos' ? (
          <>
            <label>
              Mã combo
              <Input
                name="code"
                required
                maxLength={32}
                pattern="[A-Z0-9]+(-[A-Z0-9]+)*"
                title="Chữ in hoa, số và dấu gạch nối"
                defaultValue={combo?.code}
              />
            </label>
            <label>
              Tên combo
              <Input
                name="name"
                required
                maxLength={120}
                defaultValue={combo?.name}
              />
            </label>
            <label>
              Mô tả
              <Input
                name="description"
                maxLength={500}
                defaultValue={combo?.description}
              />
            </label>
            <label>
              Giá (VND)
              <Input
                {...amount}
                name="priceVnd"
                defaultValue={combo?.priceVnd}
              />
            </label>
            <label className="grid-cols-[auto_1fr] items-center">
              <input
                type="checkbox"
                name="active"
                defaultChecked={combo?.isActive ?? true}
              />
              Đang bán
            </label>
          </>
        ) : (
          <>
            <div className="grid gap-1 rounded-control bg-muted p-3 wrap-anywhere">
              <strong>
                {action.item.movieTitle} · {action.item.format}
              </strong>
              <span>
                {action.item.cinemaName} · {action.item.roomName}
              </span>
              <span className="font-semibold tabular-nums">
                {formatDate(action.item.startsAtIso)} ·{' '}
                {formatTime(action.item.startsAtIso)} –{' '}
                {formatTime(action.item.endsAtIso)}
                {toDateKey(action.item.startsAtIso) !==
                  toDateKey(action.item.endsAtIso) &&
                  ' ngày ' + formatDate(action.item.endsAtIso)}
              </span>
            </div>
            <p>
              {action.status === 'on_sale'
                ? 'Sau khi mở bán, lịch và giá vé sẽ được cố định.'
                : action.status === 'completed' &&
                    action.item.status === 'on_sale'
                  ? 'Suất đã qua giờ kết thúc. Chỉ xác nhận nếu phim đã được chiếu nhưng chưa ghi nhận lúc bắt đầu.'
                  : 'Thao tác này không thể hoàn tác.'}
            </p>
          </>
        )}
        {mutation.error && (
          <p className="text-destructive" role="alert">
            {mutation.error.message}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={mutation.isPending}
            onClick={() => close()}
          >
            Đóng
          </Button>
          <Button
            type="submit"
            loading={mutation.isPending}
            disabled={
              loading ||
              !!error ||
              beforeRelease ||
              (action.kind === 'showtimes' && !Number.isFinite(startTime))
            }
          >
            {action.kind === 'transition' ? 'Xác nhận' : 'Lưu'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
