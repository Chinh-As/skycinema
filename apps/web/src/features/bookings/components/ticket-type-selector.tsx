import { Minus, Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  MAX_SEAT_UNITS,
  countRequestedTicketUnits,
  type SeatType,
  type TicketQuantities,
  type TicketTypeOption,
} from '../seat-map-logic';

interface TicketTypeSelectorProps {
  options: readonly TicketTypeOption[];
  quantities: TicketQuantities;
  selectedByType: TicketQuantities;
  disabled?: boolean;
  isHolding?: boolean;
  onChangeQuantity: (seatType: SeatType, nextQuantity: number) => void;
}

export function TicketTypeSelector({
  options,
  quantities,
  selectedByType,
  disabled = false,
  isHolding = false,
  onChangeQuantity,
}: TicketTypeSelectorProps) {
  const requestedUnits = countRequestedTicketUnits(quantities);
  const selectedUnits = countRequestedTicketUnits(selectedByType);
  const activeOptions = options.filter(
    (option) => quantities[option.seatType] > 0,
  );

  return (
    <section
      aria-labelledby="ticket-type-heading"
      className="rounded-panel border border-border bg-card p-5 shadow-panel"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2
            id="ticket-type-heading"
            className="text-base font-semibold text-foreground"
          >
            Chọn loại vé
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Chọn số lượng cho từng loại ghế, sau đó chọn đúng số ghế tương ứng
            trên sơ đồ. Tối đa {MAX_SEAT_UNITS} chỗ (ghế đôi tính 2 chỗ).
          </p>
        </div>
        {requestedUnits > 0 && (
          <Badge tone="neutral" className="tabular-nums">
            Đã chọn {selectedUnits}/{requestedUnits} chỗ
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((option) => {
          const quantity = quantities[option.seatType];
          const isSelected = quantity > 0;
          const canDecrement = !disabled && quantity > 0;
          const canIncrement =
            !disabled && requestedUnits + option.unitSize <= MAX_SEAT_UNITS;

          return (
            <div
              key={option.id}
              className={cn(
                'flex flex-col justify-between gap-3 rounded-control border p-4 transition-colors',
                isSelected
                  ? 'border-primary bg-accent/60'
                  : 'border-border bg-background/60',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">
                    {option.label}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-highlight tabular-nums">
                    {formatPrice(option.priceVnd)}
                  </p>
                </div>
                <Badge tone={isSelected ? 'active' : 'neutral'}>
                  {option.occupancyLabel}
                </Badge>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {isSelected
                    ? `Đã chọn ${selectedByType[option.seatType]}/${quantity}`
                    : 'Chưa chọn'}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={!canDecrement}
                    aria-label={`Giảm số lượng vé ${option.label}`}
                    onClick={() =>
                      onChangeQuantity(
                        option.seatType,
                        Math.max(0, quantity - 1),
                      )
                    }
                    className="size-9"
                  >
                    <Minus className="size-4" aria-hidden="true" />
                  </Button>
                  <span
                    aria-live="off"
                    className="w-7 text-center text-base font-semibold text-foreground tabular-nums"
                  >
                    {quantity}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={!canIncrement}
                    aria-label={`Tăng số lượng vé ${option.label}`}
                    onClick={() =>
                      onChangeQuantity(option.seatType, quantity + 1)
                    }
                    className="size-9"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {isHolding && (
        <p className="mt-3 text-sm text-muted-foreground">
          Đang giữ ghế — hãy giải phóng ghế đang giữ nếu muốn đổi số lượng vé.
        </p>
      )}

      {activeOptions.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
          {activeOptions.map((option) => (
            <span key={option.id}>
              <strong className="font-semibold text-foreground">
                {option.label}:
              </strong>{' '}
              {selectedByType[option.seatType]}/{quantities[option.seatType]}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
