import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  MAX_CINEMA_UNIT_PRICE,
  type Cinema,
  type PriceSheet,
} from '@skycinema/contracts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatPrice } from '@/lib/format';
import { useToast } from '@/components/ui/toast-context';
import { useCinemaAdmin } from './cinema-admin-layout';
import {
  ticketPrices,
  ticketLabels as seatLabels,
  ticketTypes as types,
} from '@skycinema/contracts';

export function DefaultPrices({ cinema }: { cinema: Cinema }) {
  const { api, isAdmin, queryKey } = useCinemaAdmin();
  const client = useQueryClient();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const key = [...queryKey, 'default-prices', cinema.id];
  const prices = useQuery({
    queryKey: key,
    queryFn: () => api.defaultPrices(cinema.id),
  });
  const save = useMutation({
    mutationFn: (values: PriceSheet) => api.defaultPrices(cinema.id, values),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      setEditing(false);
      toast({
        title: 'Đã lưu giá mặc định cho ' + cinema.name,
        variant: 'success',
      });
    },
  });
  return (
    <section
      className="grid gap-3 rounded-panel border border-border bg-card p-4 text-sm"
      aria-labelledby="default-title"
    >
      <h2 id="default-title" className="text-base font-bold">
        Giá mặc định · {cinema.name}
      </h2>
      <p>
        Giá đôi tính cho cả cặp. Ghế thường và VIP dùng giá đơn. Áp dụng khi tạo
        suất mới. Suất đã tạo giữ nguyên giá.
      </p>
      {prices.isPending ? (
        <p role="status">Đang tải giá…</p>
      ) : prices.isError ? (
        <div role="alert">
          {prices.error.message}{' '}
          <Button onClick={() => void prices.refetch()}>Thử lại</Button>
        </div>
      ) : editing && isAdmin ? (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            save.mutate({
              adult: Number(values.get('adult')),
              adultCouple: Number(values.get('adultCouple')),
              student: Number(values.get('student')),
              studentCouple: Number(values.get('studentCouple')),
            });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {types.map((type) => (
              <label className="grid gap-1 font-semibold" key={type}>
                {seatLabels[type]} (VND)
                <Input
                  required
                  type="number"
                  min={1}
                  max={MAX_CINEMA_UNIT_PRICE}
                  name={type}
                  defaultValue={
                    prices.data ? ticketPrices(prices.data)[type] : undefined
                  }
                />
              </label>
            ))}
          </div>
          {save.error && (
            <p role="alert" className="text-destructive">
              {save.error.message}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending}>
              Lưu giá mặc định
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={save.isPending}
              onClick={() => setEditing(false)}
            >
              Hủy
            </Button>
          </div>
        </form>
      ) : (
        <>
          {prices.data ? (
            <dl className="flex flex-wrap gap-x-8 gap-y-2">
              {types.map((type) => (
                <div key={type}>
                  <dt>{seatLabels[type]}</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatPrice(ticketPrices(prices.data!)[type]!)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>
              Chưa có giá mặc định. Quản trị viên cần đặt giá cho từng suất
              trước khi mở bán.
            </p>
          )}
          {isAdmin && (
            <Button
              className="justify-self-start"
              variant="secondary"
              onClick={() => {
                save.reset();
                setEditing(true);
              }}
            >
              Thiết lập giá mặc định
            </Button>
          )}
        </>
      )}
    </section>
  );
}
