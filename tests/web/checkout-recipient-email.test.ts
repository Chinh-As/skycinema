import { describe, expect, it } from 'vitest';
import { resolveCheckoutRecipientEmail } from '../../apps/web/src/features/bookings/bookings-logic';

describe('automatic checkout recipient', () => {
  it('uses the signed-in account email even if a different form value is submitted', () => {
    expect(
      resolveCheckoutRecipientEmail('buyer@gmail.com', 'different@example.com'),
    ).toBe('buyer@gmail.com');
  });
  it('uses the entered email for guest checkout', () => {
    expect(resolveCheckoutRecipientEmail(undefined, ' guest@gmail.com ')).toBe(
      'guest@gmail.com',
    );
  });
  it('keeps missing guest email empty so existing validation rejects it', () => {
    expect(resolveCheckoutRecipientEmail(undefined, '   ')).toBe('');
  });
});
