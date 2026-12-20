// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeatMap } from '../../apps/web/src/features/bookings/components/seat-map';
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
});
