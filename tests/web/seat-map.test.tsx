// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeatMap } from '../../apps/web/src/features/bookings/components/seat-map';
import { ExpiredHoldDialog } from '../../apps/web/src/features/bookings/components/seat-selection-dialogs';
import { BookingSummarySidebar } from '../../apps/web/src/features/bookings/components/booking-summary-sidebar';
import type { SeatMapItemDto } from '@skycinema/contracts';

const seats: SeatMapItemDto[] = [
  {
    id: 'seat-A1',
    code: 'A1',
    row: 'A',
    col: 1,
    type: 'standard',
    priceVnd: 75_000,
    seatCount: 1,
    isAvailable: true,
    status: 'available',
  },
  {
    id: 'seat-A2',
    code: 'A2',
    row: 'A',
    col: 2,
    type: 'standard',
    priceVnd: 75_000,
    seatCount: 1,
    isAvailable: false,
    status: 'sold',
  },
];

describe('SeatMap component (T059)', () => {
  afterEach(() => cleanup());

  it.each([null, 1, 2, 3])(
    'requires selected capacity to match quantity %s on both continue buttons',
    (ticketCount) => {
      const couple = {
        ...seats[0],
        type: 'couple' as const,
        seatCount: 2 as const,
      };
      render(
        <BookingSummarySidebar
          seats={[couple]}
          selectedIds={[couple.id]}
          ticketCount={ticketCount}
          holdSession={null}
          remainingSeconds={0}
          isSubmitting={false}
          isSalesClosed={false}
          selectionError={null}
          onRemoveSeat={vi.fn()}
          onHoldAndContinue={vi.fn()}
          onReleaseHold={vi.fn()}
        />,
      );
      for (const button of screen.getAllByRole('button', {
        name: /Tiếp tục/,
      })) {
        if (ticketCount === 2) expect(button).toBeEnabled();
        else expect(button).toBeDisabled();
      }
    },
  );

  it('shows only seat types in this room and prices each pair once at the current showtime rate', () => {
    const props = {
      rows: ['A'],
      selectedIds: [],
      heldIds: [],
      conflictMessage: null,
      onToggleSeat: vi.fn(),
      onRefreshMap: vi.fn(),
    };
    const regular = { ...seats[0]!, priceVnd: 80_000 };
    const couple = {
      ...seats[1]!,
      type: 'couple' as const,
      seatCount: 2 as const,
      priceVnd: 190_000,
    };
    const { rerender } = render(
      <SeatMap {...props} seats={[regular, couple]} />,
    );
    expect(screen.getByText('Thường (80.000 đ)')).toBeVisible();
    expect(screen.getByText('Ghế đôi = 2 chỗ (190.000 đ/cặp)')).toBeVisible();
    expect(screen.queryByText(/^VIP \(/)).toBeNull();
    rerender(
      <SeatMap
        {...props}
        seats={[{ ...regular, type: 'vip', priceVnd: 115_000 }]}
      />,
    );
    expect(screen.getByText('VIP (115.000 đ)')).toBeVisible();
    expect(screen.queryByText(/^Ghế đôi =/)).toBeNull();
    expect(screen.queryByText(/^Thường \(/)).toBeNull();
  });

  it('allows toggling available seats and disables sold seats', () => {
    const onToggle = vi.fn();
    render(
      <SeatMap
        rows={['A']}
        seats={seats}
        selectedIds={[]}
        onToggleSeat={onToggle}
      />,
    );

    const a1 = screen.getByRole('button', { name: /A1/ });
    const a2 = screen.getByRole('button', { name: /A2/ });
    expect(a2).toBeDisabled();

    fireEvent.click(a1);
    expect(onToggle).toHaveBeenCalledWith('seat-A1');
  });

  it('shows the expired hold notice and refreshes the authoritative map on recovery', () => {
    const onRefreshMap = vi.fn();
    const prototype = HTMLDialogElement.prototype;
    const showModal = Object.getOwnPropertyDescriptor(prototype, 'showModal');
    const close = Object.getOwnPropertyDescriptor(prototype, 'close');
    Object.defineProperty(prototype, 'showModal', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    });
    Object.defineProperty(prototype, 'close', {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
      },
    });
    try {
      render(
        <MemoryRouter>
          <ExpiredHoldDialog
            open
            expiredSeatCodes={['A1', 'A2']}
            onClose={vi.fn()}
            onRefreshMap={onRefreshMap}
          />
        </MemoryRouter>,
      );

      expect(screen.getByRole('dialog')).toHaveTextContent('A1, A2');
      expect(screen.getByRole('dialog')).toHaveTextContent('đã hết hạn');
      fireEvent.click(screen.getByRole('button', { name: 'Chọn lại ghế' }));
      expect(onRefreshMap).toHaveBeenCalledOnce();
    } finally {
      cleanup();
      if (showModal) Object.defineProperty(prototype, 'showModal', showModal);
      else Reflect.deleteProperty(prototype, 'showModal');
      if (close) Object.defineProperty(prototype, 'close', close);
      else Reflect.deleteProperty(prototype, 'close');
    }
  });
});
