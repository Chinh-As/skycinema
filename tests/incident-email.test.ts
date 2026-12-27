import { describe, it, expect } from 'vitest';
import { enqueueNotificationEmailSchema } from '@skycinema/contracts';
import { renderNotificationEmail } from '../services/notification/src/modules/emails/templates';
describe('Incident and refund email', () => {
  const base = {
    templateKey: 'booking_cancelled',
    recipientEmail: 'guest@example.com',
    referenceType: 'booking',
    referenceId: 'booking-1',
    payload: {
      bookingCode: 'SKC-TEST-01',
      refundAmountVnd: 150000,
      refundStatus: 'pending',
      reason: 'Máy chiếu lỗi <script>alert(1)</script>',
    },
  };
  it('includes the incident reason as escaped text', async () => {
    const mail = await renderNotificationEmail(
      enqueueNotificationEmailSchema.parse(base),
    );
    expect(mail.text).toContain('Máy chiếu lỗi');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.html).not.toContain('<script>');
  });
  it('reports completed refund distinctly from an initial cancellation', async () => {
    const mail = await renderNotificationEmail(
      enqueueNotificationEmailSchema.parse({
        ...base,
        payload: {
          ...base.payload,
          refundStatus: 'refunded',
          isRefundUpdate: true,
        },
      }),
    );
    expect(mail.subject).toContain('Đã hoàn tiền');
    expect(mail.text).toContain('150.000');
    expect(mail.text).toContain('không chuyển tiền thật');
  });
});
