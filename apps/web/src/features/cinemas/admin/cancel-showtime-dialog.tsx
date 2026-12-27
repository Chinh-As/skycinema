import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ScheduleItem } from '@skycinema/contracts';
import { cancelShowtimeRequestSchema } from '@skycinema/contracts';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast-context';
import { formatDate, formatTime, formatPrice } from '@/lib/format';
import { useCinemaAdmin } from './cinema-admin-layout';

export function CancelShowtimeDialog({
  item,
  close,
}: {
  item: ScheduleItem;
  close: () => void;
}) {
  const { schedule, queryKey } = useCinemaAdmin();
  const client = useQueryClient(),
    { toast } = useToast();
  const [reason, setReason] = useState(''),
    [confirmed, setConfirmed] = useState(false);
  const preview = useQuery({
    queryKey: [...queryKey, 'cancel-preview', item.id],
    queryFn: () => schedule.cancelPreview(item.id),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const valid = cancelShowtimeRequestSchema.safeParse({ reason });
  const mutation = useMutation({
    mutationFn: () => schedule.cancel(item.id, reason.trim()),
    onSuccess: async ({ data }) => {
      await Promise.all(
        [
          queryKey,
          ['showtimes'],
          ['movies'],
          ['admin-bookings'],
          ['bookings-history-all'],
          ['booking-detail'],
          ['showtime-seat-map', item.id],
          ['live-payment'],
        ].map((key) => client.invalidateQueries({ queryKey: key })),
      );
      toast({
        title: 'Đã hủy suất chiếu',
        description: `Đã hủy ${data.cancelledBookings} đơn, giải phóng ${data.releasedHolds} phiên giữ ghế. ${data.refundJobs} yêu cầu hoàn tiền được xử lý ở nền.`,
        variant: 'success',
      });
      close();
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (
      !preview.isFetching &&
      valid.success &&
      confirmed &&
      !mutation.isPending
    )
      mutation.mutate();
  }
  return (
    <Dialog
      open
      title="Hủy suất do sự cố rạp"
      dismissible={!mutation.isPending}
      onClose={close}
    >
      <form onSubmit={submit} className="grid gap-4 text-sm">
        <p className="rounded-control bg-muted p-3">
          <strong>{item.movieTitle}</strong>
          <br />
          {item.cinemaName} · {item.roomName}
          <br />
          {formatDate(item.startsAtIso)} · {formatTime(item.startsAtIso)}
        </p>
        {preview.isPending ? (
          <p role="status">Đang tính số đơn và số tiền hoàn…</p>
        ) : preview.isError ? (
          <p role="alert">
            Chưa lấy được số liệu. Hãy kiểm tra đơn và vé trước khi hủy.{' '}
            <Button
              type="button"
              variant="secondary"
              onClick={() => void preview.refetch()}
            >
              Thử lại
            </Button>
          </p>
        ) : (
          <div className="space-y-1 rounded-control border border-destructive/40 p-3">
            <p>
              {preview.data.bookingCount} đơn bị ảnh hưởng · Dự kiến hoàn{' '}
              {formatPrice(preview.data.refundAmountVnd)}
            </p>
            <strong className="text-destructive">
              {preview.data.checkedInTickets} vé đã soát sẽ bị vô hiệu
            </strong>
            <p>
              Số liệu có thể thay đổi đến lúc xác nhận. Nếu suất đã chiếu xong,
              hãy đóng cửa sổ này và xác nhận đã chiếu.
            </p>
          </div>
        )}
        <p>
          Thao tác sẽ dừng bán và check-in, hủy các đơn, vô hiệu cả vé đã
          check-in. Đơn đã thanh toán được hoàn toàn bộ tiền vé và combo, kể cả
          sát giờ hoặc đang chiếu. Đây là hoàn tiền mô phỏng, không chuyển tiền
          thật.
        </p>
        <label className="grid gap-1.5 font-semibold">
          Lý do sự cố
          <textarea
            required
            minLength={10}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="min-h-24 w-full rounded-control border border-field bg-background p-3 text-foreground"
            placeholder="Ví dụ: Máy chiếu gặp sự cố, không thể tiếp tục phục vụ suất chiếu."
          />
        </label>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            required
          />
          Tôi xác nhận rạp không thể phục vụ suất này và đồng ý hủy, hoàn tiền
          toàn bộ các đơn bị ảnh hưởng. Không thể khôi phục suất sau khi hủy.
        </label>
        <p className="text-muted-foreground">
          Email thông báo được xếp hàng gửi. Nếu Payment tạm lỗi, hệ thống sẽ
          thử lại hoàn tiền. Theo dõi tại Quản lý đặt chỗ.
        </p>
        {mutation.error && (
          <p role="alert" className="text-destructive">
            {mutation.error.message}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={mutation.isPending}
            onClick={close}
          >
            Đóng
          </Button>
          <Button
            type="submit"
            variant="danger"
            loading={mutation.isPending}
            disabled={preview.isFetching || !valid.success || !confirmed}
          >
            Xác nhận hủy suất
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
