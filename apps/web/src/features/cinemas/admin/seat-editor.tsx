import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Armchair,
  Crown,
  Heart,
  Minus,
  Plus,
  Trash2,
  Footprints,
  Wrench,
} from 'lucide-react';
import {
  MAX_LAYOUT_SEATS,
  numberRoomSeats,
  type CinemaRoomSeats,
  type SeatPosition,
} from '@skycinema/contracts';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-context';
import { cn } from '@/lib/utils';
import { useCinemaAdmin } from './cinema-admin-layout';
import { CinemaAdminError } from '../api/cinemas-api';

const tools = {
  standard: {
    name: 'Thường',
    icon: Armchair,
    style: 'border-field bg-card text-foreground',
  },
  vip: {
    name: 'VIP',
    icon: Crown,
    style:
      'border-highlight bg-cream text-foreground night:bg-status-draft-soft',
  },
  couple: {
    name: 'Đôi',
    icon: Heart,
    style: 'border-primary bg-accent text-accent-foreground',
  },
  aisle: {
    name: 'Lối đi',
    icon: Footprints,
    style: 'border-dashed border-field text-muted-foreground',
  },
};
type Tool = keyof typeof tools;
type Brush = Tool | 'maintenance';
type Cell = { type: Tool; isAvailable: boolean };
type Row = { label: string; cells: Cell[] };

function applyBrush(cell: Cell, brush: Brush): Cell {
  if (brush === 'maintenance')
    return { ...cell, isAvailable: !cell.isAvailable };
  return { type: brush, isAvailable: brush === 'aisle' || cell.isAvailable };
}

function initialRows(layout: CinemaRoomSeats): Row[] {
  return layout.rows.map((label) => {
    const items = layout.seats.filter((s) => s.row === label);
    const cells = Array<Cell>(Math.max(...items.map((s) => s.col))).fill({
      type: 'aisle',
      isAvailable: true,
    });
    for (const { col, type, isAvailable } of items)
      cells[col - 1] = { type, isAvailable };
    return { label, cells };
  });
}
function nextLabel(rows: Row[]) {
  for (let i = 0; i < MAX_LAYOUT_SEATS; i++) {
    let label = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
      label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
    if (!rows.some((r) => r.label === label)) return label;
  }
  return '';
}

export function SeatEditor({
  layout,
  close,
}: {
  layout: CinemaRoomSeats;
  close: (saved?: CinemaRoomSeats) => void;
}) {
  const { api } = useCinemaAdmin();
  const { toast } = useToast();
  const [rows, setRows] = useState(() => initialRows(layout));
  const [label, setLabel] = useState(() => nextLabel(rows));
  const [width, setWidth] = useState('8');
  const [brush, paint] = useState<Brush>(
    layout.locked || layout.maintenanceOnly ? 'maintenance' : 'standard',
  );
  const newCell: Cell = {
    type: brush === 'maintenance' ? 'standard' : brush,
    isAvailable: true,
  };
  const [confirm, setConfirm] = useState<'save' | 'cancel'>();
  const [error, setError] = useState('');
  const seats = rows.flatMap(({ label, cells }) =>
    cells.flatMap<SeatPosition>(({ type, isAvailable }, i) =>
      type === 'aisle' ? [] : [{ row: label, col: i + 1, type, isAvailable }],
    ),
  );
  const codes = new Map(
    numberRoomSeats(seats).map((s) => [s.row + s.col, s.code]),
  );
  const capacity = seats.reduce(
    (sum, s) => sum + (s.type === 'couple' ? 2 : 1),
    0,
  );
  const sellable = seats.reduce(
    (sum, s) => sum + (s.isAvailable ? (s.type === 'couple' ? 2 : 1) : 0),
    0,
  );
  const count = rows.reduce((n, row) => n + row.cells.length, 0);
  const save = useMutation({
    mutationFn: () =>
      api.saveSeats(layout.cinemaId, layout.roomId, {
        version: layout.version,
        confirmPublishedChanges: layout.locked || layout.maintenanceOnly,
        seats,
      }),
    onSuccess: (saved) => {
      toast({ title: 'Đã lưu sơ đồ ghế', variant: 'success' });
      close(saved);
    },
    onError: () => setConfirm(undefined),
  });
  const conflict =
    save.error instanceof CinemaAdminError && save.error.status === 409;
  function replace(row: Row, cells: Cell[]) {
    const next = cells.length
      ? rows.map((r) => (r === row ? { ...row, cells } : r))
      : rows.filter((r) => r !== row);
    setRows(next);
    setError('');
  }
  function resize(target: number) {
    let change = target - capacity;
    const next = rows.map((row) => ({ ...row, cells: [...row.cells] }));
    if (change > 0) {
      if (count + change > MAX_LAYOUT_SEATS)
        return setError('Tối đa ' + MAX_LAYOUT_SEATS + ' ô trong sơ đồ.');
      const columns = Number(width);
      if (!Number.isInteger(columns) || columns < 1 || columns > 100)
        return setError('Số ô mỗi hàng phải từ 1 đến 100.');
      while (change > 0) {
        const amount = Math.min(change, columns);
        next.push({
          label: nextLabel(next),
          cells: Array<Cell>(amount).fill({
            type: 'standard',
            isAvailable: true,
          }),
        });
        change -= amount;
      }
    }
    while (change < 0 && next.length) {
      const row = next[next.length - 1]!;
      const cell = row.cells.pop();
      if (!row.cells.length) next.pop();
      if (!cell || cell.type === 'aisle') continue;
      change += cell.type === 'couple' ? 2 : 1;
      if (change > 0)
        return setError(
          'Không thể tách ghế đôi. Hãy chọn sức chứa khác hoặc sửa ghế thủ công.',
        );
    }
    setError('');
    setRows(
      next.filter((row) => row.cells.some((cell) => cell.type !== 'aisle')),
    );
    setLabel(nextLabel(next));
  }
  const invalid = rows.some((r) => r.cells.every((c) => c.type === 'aisle'));
  return (
    <section
      aria-label="Chỉnh sửa sơ đồ ghế"
      className="grid min-w-0 gap-5 p-4 sm:p-6"
    >
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          resize(Number(new FormData(e.currentTarget).get('capacity')));
        }}
      >
        <label className="grid gap-1 text-sm font-semibold">
          Sức chứa (chỗ)
          <Input
            key={capacity}
            type="number"
            name="capacity"
            min={1}
            max={MAX_LAYOUT_SEATS * 2}
            required
            defaultValue={capacity || ''}
          />
        </label>
        <Button type="submit" variant="secondary">
          Áp dụng sức chứa
        </Button>
        <p className="w-full text-sm text-muted-foreground">
          Tăng để thêm hàng ghế thường theo số ô mỗi hàng. Giảm để bỏ ghế từ
          cuối sơ đồ. Kiểm tra bản xem trước rồi lưu.
        </p>
      </form>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (rows.some((r) => r.label === label))
            return setError('Hàng ' + label + ' đã tồn tại.');
          if (count + Number(width) > MAX_LAYOUT_SEATS)
            return setError('Tối đa ' + MAX_LAYOUT_SEATS + ' ô trong sơ đồ.');
          const next = [
            ...rows,
            {
              label,
              cells: Array<Cell>(Number(width)).fill(
                brush === 'aisle'
                  ? { type: 'standard', isAvailable: true }
                  : newCell,
              ),
            },
          ].sort(
            (a, b) =>
              a.label.length - b.label.length || a.label.localeCompare(b.label),
          );
          setError('');
          setRows(next);
          setLabel(nextLabel(next));
        }}
      >
        <label className="grid w-24 gap-1 text-sm font-semibold">
          Tên hàng
          <Input
            required
            pattern="[A-Z]{1,3}"
            title="Từ 1 đến 3 chữ cái A–Z"
            maxLength={3}
            value={label}
            onChange={(e) => setLabel(e.target.value.toUpperCase())}
          />
        </label>
        <label className="grid w-32 gap-1 text-sm font-semibold">
          Số ô mỗi hàng
          <Input
            required
            type="number"
            min={1}
            max={100}
            value={width}
            onChange={(e) => setWidth(e.target.value)}
          />
        </label>
        <Button type="submit" variant="secondary">
          <Plus aria-hidden />
          Thêm hàng
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-2">
        <p className="text-sm">
          Chọn loại ghế rồi bấm vào ô cần đổi. Một ghế đôi chiếm một ô và tính
          hai chỗ.
        </p>
        <div
          role="group"
          aria-label="Loại vị trí"
          className="flex flex-wrap gap-2"
        >
          {(Object.keys(tools) as Tool[]).map((key) => {
            const { name, icon: Icon } = tools[key];
            return (
              <Button
                key={key}
                aria-pressed={brush === key}
                variant={brush === key ? 'default' : 'secondary'}
                onClick={() => paint(key)}
              >
                <Icon aria-hidden />
                {name}
              </Button>
            );
          })}
          <Button
            aria-pressed={brush === 'maintenance'}
            variant={brush === 'maintenance' ? 'default' : 'secondary'}
            onClick={() => paint('maintenance')}
          >
            <Wrench aria-hidden /> Bảo trì
          </Button>
        </div>
        {brush === 'maintenance' && (
          <p className="text-sm text-muted-foreground">
            Bấm vào ghế để ngừng bán. Bấm lại để đưa ghế vào bán.
          </p>
        )}
      </div>
      <div
        role="region"
        aria-label="Bản xem trước"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        className="min-w-0 overflow-x-auto rounded-panel border border-border bg-muted/40 p-3 sm:p-5"
      >
        <div className="mx-auto grid w-max min-w-full gap-3">
          <p className="mx-auto mb-3 w-2/3 rounded-control border-t-4 border-primary bg-card py-2 text-center text-sm font-semibold">
            Màn hình
          </p>
          {!rows.length && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Thêm hàng để bắt đầu.
            </p>
          )}
          {rows.map((row) => (
            <div key={row.label} className="flex items-center gap-2">
              <strong className="w-9 text-center text-sm">{row.label}</strong>
              {row.cells.map(({ type, isAvailable }, i) => {
                const { name, icon, style } = tools[type];
                const Icon = isAvailable ? icon : Wrench;
                const code = codes.get(row.label + (i + 1));
                return (
                  <button
                    key={i}
                    type="button"
                    className={cn(
                      'grid h-16 w-20 cursor-pointer place-items-center rounded-control border p-1 text-xs font-semibold hover:ring-2 hover:ring-primary focus-visible:ring-2 focus-visible:ring-primary',
                      isAvailable
                        ? style
                        : 'border-destructive bg-card text-destructive',
                      'disabled:cursor-not-allowed disabled:opacity-50',
                    )}
                    aria-label={
                      'Hàng ' +
                      row.label +
                      ', ô ' +
                      (i + 1) +
                      ', ' +
                      name +
                      (code ? ', ' + code : '') +
                      (isAvailable ? '' : ', bảo trì')
                    }
                    disabled={brush === 'maintenance' && type === 'aisle'}
                    onClick={() =>
                      replace(
                        row,
                        row.cells.map((c, j) =>
                          i === j ? applyBrush(c, brush) : c,
                        ),
                      )
                    }
                  >
                    <Icon aria-hidden className="size-4" />
                    {code ?? name}
                  </button>
                );
              })}

              <Button
                variant="secondary"
                size="icon"
                disabled={row.cells.length >= 100 || count >= MAX_LAYOUT_SEATS}
                aria-label={'Thêm ô hàng ' + row.label}
                onClick={() => replace(row, [...row.cells, newCell])}
              >
                <Plus aria-hidden />
              </Button>
              <Button
                variant="secondary"
                size="icon"
                disabled={row.cells.length === 1}
                aria-label={'Bớt ô hàng ' + row.label}
                onClick={() => replace(row, row.cells.slice(0, -1))}
              >
                <Minus aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={'Bỏ hàng ' + row.label}
                onClick={() => replace(row, [])}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Ghế được đánh số từ trái sang phải. Ô lối đi ở cuối hàng sẽ được bỏ khi
        lưu.
      </p>
      {invalid && (
        <p role="alert" className="text-sm text-destructive">
          Mỗi hàng cần ít nhất một ghế. Hãy bỏ hàng trống hoặc thêm ghế.
        </p>
      )}
      {save.error && (
        <p role="alert" className="text-destructive">
          {save.error.message}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <strong role="status">
          {rows.length} hàng · {capacity} chỗ
          {sellable < capacity && ` · Mở bán được ${sellable} chỗ`}
        </strong>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setConfirm('cancel')}>
            {conflict ? 'Tải lại' : 'Hủy sửa'}
          </Button>
          <Button
            disabled={!capacity || invalid || conflict || save.isPending}
            onClick={() => setConfirm('save')}
          >
            Lưu sơ đồ
          </Button>
        </div>
      </div>
      <Dialog
        open={!!confirm}
        title={confirm === 'save' ? 'Lưu sơ đồ ghế?' : 'Bỏ các thay đổi?'}
        dismissible={!save.isPending}
        onClose={() => setConfirm(undefined)}
        description={
          confirm === 'save'
            ? layout.locked
              ? 'Áp dụng cho các suất sắp chiếu của phòng với ' +
                capacity +
                ' chỗ, trong đó ' +
                sellable +
                ' chỗ có thể bán. Các ghế đã bán hoặc đang giữ phải giữ nguyên.'
              : 'Phòng sẽ có ' +
                capacity +
                ' chỗ. Mã ghế được cập nhật theo sơ đồ mới.'
            : 'Các thay đổi chưa lưu sẽ bị mất.'
        }
        footer={
          <>
            <Button
              variant="secondary"
              disabled={save.isPending}
              onClick={() => setConfirm(undefined)}
            >
              Quay lại
            </Button>
            <Button
              variant={confirm === 'save' ? 'default' : 'danger'}
              loading={save.isPending}
              onClick={() => (confirm === 'save' ? save.mutate() : close())}
            >
              Xác nhận
            </Button>
          </>
        }
      />
    </section>
  );
}
