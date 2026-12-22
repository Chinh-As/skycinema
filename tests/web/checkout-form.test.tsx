// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CheckoutComboPicker } from '../../apps/web/src/features/bookings/components/checkout-combo-picker';

describe('CheckoutComboPicker component (T059)', () => {
  afterEach(() => cleanup());

  it('renders Vietnamese empty state when no combos are active', () => {
    render(
      <CheckoutComboPicker
        combos={[]}
        isLoading={false}
        errorMessage={null}
        isExpired={false}
        onRetry={vi.fn()}
        onUpdateQuantity={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/Hiện chưa có combo bắp nước mở bán/),
    ).toBeInTheDocument();
  });

  it('increments combo quantity when + button is clicked', () => {
    const onUpdateQuantity = vi.fn();
    render(
      <CheckoutComboPicker
        combos={[
          {
            id: 'c1',
            name: 'Combo Sky Solo',
            description: '1 bắp + 1 nước',
            priceVnd: 79_000,
            quantity: 0,
          },
        ]}
        isLoading={false}
        errorMessage={null}
        isExpired={false}
        onRetry={vi.fn()}
        onUpdateQuantity={onUpdateQuantity}
      />,
    );
    const inc = screen.getByRole('button', { name: /Tăng số lượng/i });
    fireEvent.click(inc);
    expect(onUpdateQuantity).toHaveBeenCalledWith('c1', 1);
  });
});
