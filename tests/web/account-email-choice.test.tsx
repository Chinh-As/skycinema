// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AccountEmailChoice } from '../../apps/web/src/features/bookings/components/account-email-choice';
afterEach(cleanup);
it('lets a signed-in customer select their account Gmail without submitting checkout', () => {
  const select = vi.fn();
  const submit = vi.fn();
  render(
    <form onSubmit={submit}>
      <AccountEmailChoice
        email="buyer@gmail.com"
        disabled={false}
        onSelect={select}
      />
    </form>,
  );
  expect(screen.getByText(/buyer@gmail.com/)).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'Dùng email tài khoản để nhận vé' }),
  );
  expect(select).toHaveBeenCalledWith('buyer@gmail.com');
  expect(submit).not.toHaveBeenCalled();
});
it('does not offer an account email to guest customers', () => {
  render(
    <AccountEmailChoice
      email={undefined}
      disabled={false}
      onSelect={vi.fn()}
    />,
  );
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
it('prevents changing email through this action after expiry or while submitting', () => {
  const select = vi.fn();
  render(
    <AccountEmailChoice email="buyer@gmail.com" disabled onSelect={select} />,
  );
  const button = screen.getByRole('button');
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(select).not.toHaveBeenCalled();
});
