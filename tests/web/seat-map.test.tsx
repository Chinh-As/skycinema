// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeatMap } from '../../apps/web/src/features/bookings/components/seat-map';
import { ExpiredHoldDialog } from '../../apps/web/src/features/bookings/components/seat-selection-dialogs';
import { BookingSummarySidebar } from '../../apps/web/src/features/bookings/components/booking-summary-sidebar';
import { HoldCountdownCard } from '../../apps/web/src/features/bookings/components/hold-countdown-card';
import { TicketTypeSelector } from '../../apps/web/src/features/bookings/components/ticket-type-selector';
import { buildTicketTypeOptions } from '../../apps/web/src/features/bookings/seat-map-logic';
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
          hasActiveHold={false}
          selectionMatchesHold={false}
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

  it('shows per-seat prices, VIP labels and student fares before selection', () => {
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
    expect(screen.getByText('Ghế đơn')).toBeVisible();
    expect(screen.getByText('Ghế đôi (2 chỗ)')).toBeVisible();
    expect(screen.getByText(/Thường · 80\.000/)).toBeVisible();
    expect(screen.getByText(/Đôi .*190\.000/)).toBeVisible();
    const standardSeat = screen.getByRole('button', { name: /A1, Ghế đơn/ });
    expect(standardSeat.className).not.toContain('border-t-highlight');
    rerender(
      <SeatMap
        {...props}
        seats={[
          {
            ...regular,
            type: 'vip',
            priceVnd: 115_000,
            studentPriceVnd: 70_000,
          },
        ]}
      />,
    );
    const vipSeat = screen.getByRole('button', { name: /A1 VIP, Ghế đơn/ });
    expect(vipSeat).toHaveTextContent('A1 VIP');
    expect(vipSeat).toHaveAccessibleName(/VIP.*115\.000.*HSSV-U22 70\.000/);
    const options = buildTicketTypeOptions([
      { ...regular, type: 'vip', priceVnd: 115_000, studentPriceVnd: 80_000 },
      regular,
    ]);
    expect(options[0]).toMatchObject({ priceVnd: 80_000, hasPriceRange: true });
    expect(options[1]).toMatchObject({
      priceVnd: 80_000,
      hasPriceRange: false,
    });
    expect(screen.queryByText('Ghế đôi (2 chỗ)')).toBeNull();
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
    expect(a1.querySelector('svg')).toBeNull();
    expect(a2.querySelector('svg')).toBeNull();

    fireEvent.click(a1);
    expect(onToggle).toHaveBeenCalledWith('seat-A1');
  });

  it('removes the own-hold outline when the session ends before the map refreshes', () => {
    const onToggleSeat = vi.fn();
    const props = {
      rows: ['A'],
      seats: [
        { ...seats[0]!, status: 'held_by_me' as const },
        { ...seats[1]!, status: 'held_by_other' as const },
      ],
      selectedIds: [],
      conflictMessage: null,
      onToggleSeat,
      onRefreshMap: vi.fn(),
    };
    const { rerender } = render(<SeatMap {...props} heldIds={['seat-A1']} />);
    const ownSeat = screen.getByRole('button', { name: /A1, .*Bạn đang giữ/ });
    expect(ownSeat).toHaveClass('border-highlight');
    expect(ownSeat).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(ownSeat);
    expect(onToggleSeat).toHaveBeenCalledWith('seat-A1');
    expect(
      screen.getByRole('button', { name: /A2, .*Đang được giữ/ }),
    ).toBeDisabled();

    rerender(<SeatMap {...props} heldIds={[]} />);
    expect(ownSeat).toHaveAccessibleName(/Trống/);
    expect(ownSeat).not.toHaveClass('border-highlight');
  });

  it('renders TicketTypeSelector stepper controls and respects the 8-unit cap', () => {
    const onChange = vi.fn();
    const couple: SeatMapItemDto = {
      ...seats[0]!,
      id: 'seat-C1',
      code: 'C1-C2',
      type: 'couple',
      seatCount: 2,
      priceVnd: 200_000,
    };
    const options = buildTicketTypeOptions([seats[0]!, couple]);
    render(
      <TicketTypeSelector
        options={options}
        quantities={{
          adult: 1,
          student: 1,
          adultCouple: 1,
          studentCouple: 2,
        }}
        selectedByGroup={{ single: 1, couple: 0 }}
        onChangeQuantity={onChange}
      />,
    );

    expect(screen.getByText('Đã chọn 1/8 chỗ')).toBeVisible();
    expect(screen.getByText('Ghế đơn:')).toBeVisible();
    expect(screen.getByText('Ghế đôi:')).toBeVisible();
    // 1 + 1 + 3*2 = 8 -> increment buttons should be disabled at cap
    for (const label of [
      'Người lớn',
      'HSSV-U22',
      'Người lớn đôi',
      'HSSV-U22 đôi',
    ]) {
      expect(
        screen.getByRole('button', { name: `Tăng số lượng vé ${label}` }),
      ).toBeDisabled();
    }
    fireEvent.click(
      screen.getByRole('button', { name: 'Giảm số lượng vé HSSV-U22' }),
    );
    expect(onChange).toHaveBeenCalledWith('student', 0);
  });

  it('labels each selected seat with its ticket category and student price in the summary', () => {
    const single = { ...seats[0]!, priceVnd: 80_000, studentPriceVnd: 60_000 };
    const other = {
      ...seats[0]!,
      id: 'seat-A3',
      code: 'A3',
      priceVnd: 80_000,
      studentPriceVnd: 60_000,
    };
    const couple = {
      ...seats[0]!,
      id: 'seat-C1',
      code: 'C1',
      type: 'couple' as const,
      seatCount: 2 as const,
      priceVnd: 100_000,
      studentPriceVnd: 90_000,
    };
    render(
      <BookingSummarySidebar
        seats={[single, other, couple]}
        selectedIds={[single.id, other.id, couple.id]}
        studentSeatIds={[other.id, couple.id]}
        hasActiveHold={false}
        selectionMatchesHold={false}
        remainingSeconds={0}
        isSubmitting={false}
        isSalesClosed={false}
        selectionError={null}
        onRemoveSeat={vi.fn()}
        onHoldAndContinue={vi.fn()}
        onReleaseHold={vi.fn()}
      />,
    );
    expect(screen.getByText('Người lớn')).toBeVisible();
    expect(screen.getByText('HSSV-U22')).toBeVisible();
    expect(screen.getByText('HSSV-U22 đôi')).toBeVisible();
    expect(screen.getAllByText(/230\.000/).length).toBeGreaterThan(0);
  });

  it('renders HoldCountdownCard states (normal, urgent, expired) with a deadline-driven SVG clock', () => {
    const { rerender, container } = render(
      <HoldCountdownCard remainingSeconds={185} />,
    );
    expect(container.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('03:05')).toBeVisible();
    expect(screen.getByText('Thời gian giữ ghế còn lại')).toBeVisible();

    rerender(<HoldCountdownCard remainingSeconds={42} />);
    expect(screen.getByText('00:42')).toBeVisible();
    expect(screen.getByText('Sắp hết thời gian giữ ghế')).toBeVisible();

    rerender(<HoldCountdownCard remainingSeconds={0} isExpired />);
    expect(screen.getByText('00:00')).toBeVisible();
    expect(screen.getByText('Đã hết thời gian giữ ghế')).toBeVisible();
    expect(container.querySelector('.hold-clock-second-hand')).toHaveAttribute(
      'transform',
      'rotate(0 22 22)',
    );
  });

  it('keeps clock hands aligned with the digits across step remounts', () => {
    const first = render(<HoldCountdownCard remainingSeconds={267} />);
    const secondHand = () => document.querySelector('.hold-clock-second-hand');
    const minuteHand = () => document.querySelector('.hold-clock-minute-hand');
    expect(screen.getByText('04:27')).toBeVisible();
    expect(secondHand()).toHaveAttribute('transform', 'rotate(162 22 22)');
    expect(minuteHand()).toHaveAttribute('transform', 'rotate(133.5 22 22)');
    first.unmount();

    const checkout = render(<HoldCountdownCard remainingSeconds={267} />);
    expect(secondHand()).toHaveAttribute('transform', 'rotate(162 22 22)');
    expect(minuteHand()).toHaveAttribute('transform', 'rotate(133.5 22 22)');
    checkout.rerender(<HoldCountdownCard remainingSeconds={253} />);
    expect(screen.getByText('04:13')).toBeVisible();
    expect(secondHand()).toHaveAttribute('transform', 'rotate(78 22 22)');
    expect(minuteHand()).toHaveAttribute('transform', 'rotate(126.5 22 22)');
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
