import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { formatPrice } from '@/lib/format';
import type { ComboItem } from '../bookings-logic';
import { ComboIllustration } from './combo-illustration';

export interface CheckoutComboPickerProps {
  combos: readonly ComboItem[];
  isLoading: boolean;
  errorMessage: string | null;
  isExpired: boolean;
  onRetry: () => void;
  onUpdateQuantity: (comboId: string, delta: number) => void;
}

export function CheckoutComboPicker({
  combos,
  isLoading,
  errorMessage,
  isExpired,
  onRetry,
  onUpdateQuantity,
}: CheckoutComboPickerProps) {
  return (
    <section
      aria-label="Chọn combo bắp nước"
      className="space-y-4 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-sans text-lg font-semibold text-foreground">
          Chọn combo bắp nước
        </h3>
        <span className="text-sm text-muted-foreground">
          Tùy chọn, tối đa 10 phần mỗi loại
        </span>
      </div>

      {isLoading ? (
        <SkeletonGroup label="Đang tải danh mục combo" className="grid gap-3">
          <Skeleton className="h-20 w-full rounded-control" />
          <Skeleton className="h-20 w-full rounded-control" />
          <Skeleton className="h-20 w-full rounded-control" />
        </SkeletonGroup>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-control border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center"
        >
          <p className="font-semibold">{errorMessage}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="shrink-0"
          >
            Thử lại
          </Button>
        </div>
      ) : combos.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Hiện chưa có combo bắp nước mở bán. Bạn vẫn có thể tiếp tục đặt vé.
        </p>
      ) : (
        <ul className="m-0 list-none divide-y divide-border p-0">
          {combos.map((combo, index) => (
            <li
              key={combo.id}
              className="flex flex-col justify-between gap-4 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 items-start gap-3.5">
                <ComboIllustration index={index} />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-base font-semibold text-foreground">
                    {combo.name}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {combo.description}
                  </p>
                  <p className="whitespace-nowrap pt-0.5 text-sm font-semibold text-highlight tabular-nums">
                    {formatPrice(combo.priceVnd)}
                  </p>
                </div>
              </div>

              <div className="inline-flex shrink-0 items-center self-start overflow-hidden rounded-control border border-field bg-card sm:self-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Giảm số lượng ${combo.name}`}
                  disabled={isExpired || combo.quantity === 0}
                  onClick={() => onUpdateQuantity(combo.id, -1)}
                  className="rounded-none border-r border-border"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </Button>
                <span
                  aria-live="polite"
                  className="inline-flex min-w-11 items-center justify-center px-2 text-base font-semibold text-foreground tabular-nums"
                >
                  {combo.quantity}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Tăng số lượng ${combo.name}`}
                  disabled={isExpired || combo.quantity >= 10}
                  onClick={() => onUpdateQuantity(combo.id, 1)}
                  className="rounded-none border-l border-border"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
