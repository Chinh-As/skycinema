import { z } from 'zod';
import { emailSchema } from './auth';

export const NOTIFICATION_TEMPLATE_KEYS = [
  'verify_email',
  'reset_password',
  'booking_ticket',
  'booking_cancelled',
  'payment_refund_required',
] as const;
export const notificationTemplateKeySchema = z.enum(NOTIFICATION_TEMPLATE_KEYS);
export type NotificationTemplateKey = z.infer<
  typeof notificationTemplateKeySchema
>;

const isoSchema = z.string().datetime({ offset: true });
const vndSchema = z.number().int().nonnegative();
const referenceIdSchema = z.string().trim().min(1).max(64);
const httpUrlSchema = z
  .string()
  .trim()
  .url()
  .max(2048)
  .refine(
    (url) => /^https?:\/\//i.test(url),
    'Liên kết phải dùng giao thức http hoặc https',
  );

export const verifyEmailPayloadSchema = z.strictObject({
  fullName: z.string().trim().min(1).max(120),
  verificationUrl: httpUrlSchema,
  expiresAtIso: isoSchema,
});

export const resetPasswordPayloadSchema = z.strictObject({
  fullName: z.string().trim().min(1).max(120),
  resetUrl: httpUrlSchema,
  expiresAtIso: isoSchema,
});

export const bookingTicketPayloadSchema = z
  .strictObject({
    bookingCode: z.string().trim().min(1).max(64),
    movieTitle: z.string().trim().min(1).max(200),
    cinemaName: z.string().trim().min(1).max(200),
    roomName: z.string().trim().min(1).max(100),
    startsAtIso: isoSchema,
    seats: z.array(z.string().trim().min(1).max(16)).min(1).max(20),
    combos: z
      .array(
        z.strictObject({
          name: z.string().trim().min(1).max(120),
          quantity: z.number().int().min(1).max(10),
        }),
      )
      .max(20)
      .default([]),
    totalVnd: vndSchema,
    /** Content encoded in the inline QR PNG rendered by the notification service. */
    qrContent: z.string().trim().min(1).max(512).optional(),
    tickets: z
      .array(
        z.strictObject({
          ticketCode: z.string().trim().min(1).max(64),
          seatCode: z.string().trim().min(1).max(16),
          qrContent: z.string().trim().min(1).max(512),
        }),
      )
      .min(1)
      .max(8)
      .optional(),
  })
  .refine(
    (payload) =>
      payload.qrContent !== undefined || payload.tickets !== undefined,
    {
      message: 'Cần mã QR cũ hoặc danh sách vé.',
      path: ['tickets'],
    },
  );

export const REFUND_RECONCILIATION_STATUSES = [
  'none',
  'required',
  'pending',
  'refunded',
  'failed',
] as const;

/** Shared by `booking_cancelled` and `payment_refund_required`. */
export const bookingRefundPayloadSchema = z.strictObject({
  bookingCode: z.string().trim().min(1).max(64),
  refundAmountVnd: vndSchema,
  refundStatus: z.enum(REFUND_RECONCILIATION_STATUSES),
  reason: z.string().trim().max(500).optional(),
  isRefundUpdate: z.boolean().optional(),
});

const baseFields = { recipientEmail: emailSchema };
const userReference = {
  referenceType: z.literal('user'),
  referenceId: referenceIdSchema,
};
const bookingReference = {
  referenceType: z.literal('booking'),
  referenceId: referenceIdSchema,
};

export const enqueueNotificationEmailSchema = z.discriminatedUnion(
  'templateKey',
  [
    z.strictObject({
      templateKey: z.literal('verify_email'),
      ...baseFields,
      ...userReference,
      payload: verifyEmailPayloadSchema,
    }),
    z.strictObject({
      templateKey: z.literal('reset_password'),
      ...baseFields,
      ...userReference,
      payload: resetPasswordPayloadSchema,
    }),
    z.strictObject({
      templateKey: z.literal('booking_ticket'),
      ...baseFields,
      ...bookingReference,
      payload: bookingTicketPayloadSchema,
    }),
    z.strictObject({
      templateKey: z.literal('booking_cancelled'),
      ...baseFields,
      ...bookingReference,
      payload: bookingRefundPayloadSchema,
    }),
    z.strictObject({
      templateKey: z.literal('payment_refund_required'),
      ...baseFields,
      ...bookingReference,
      payload: bookingRefundPayloadSchema,
    }),
  ],
);
export type EnqueueNotificationEmail = z.infer<
  typeof enqueueNotificationEmailSchema
>;

export const notificationEmailHeadersSchema = z.object({
  'idempotency-key': z.string().regex(/^[A-Za-z0-9:_-]{8,128}$/),
});

export const enqueueNotificationEmailResponseSchema = z.object({
  data: z.object({
    jobId: z.string().uuid(),
    status: z.enum([
      'pending',
      'sending',
      'sent',
      'failed',
      'cancelled',
      'retry_wait',
    ]),
    idempotentReplay: z.boolean(),
  }),
});
export type EnqueueNotificationEmailResponse = z.infer<
  typeof enqueueNotificationEmailResponseSchema
>;
