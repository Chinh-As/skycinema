import { z } from 'zod';
import { emailSchema, fullNameSchema } from './auth';

export const authEmailTemplateSchema = z.enum([
  'verify_email',
  'reset_password',
]);
export type AuthEmailTemplate = z.infer<typeof authEmailTemplateSchema>;

export const authEmailRequestSchema = z
  .object({
    template: authEmailTemplateSchema,
    userId: z.string().uuid(),
    email: emailSchema,
    fullName: fullNameSchema,
    actionUrl: z
      .string()
      .trim()
      .url()
      .max(2048)
      .refine(
        (url) => /^https?:\/\//i.test(url),
        'Liên kết phải dùng giao thức http hoặc https',
      ),
    expiresAt: z.string().datetime(),
  })
  .strict();
export type AuthEmailRequest = z.infer<typeof authEmailRequestSchema>;

export const authEmailHeadersSchema = z.object({
  'idempotency-key': z.string().regex(/^[A-Za-z0-9_-]{8,128}$/),
});

export const authEmailResponseSchema = z.object({
  data: z.object({
    id: z.string().uuid(),
    status: z.enum([
      'pending',
      'sending',
      'sent',
      'failed',
      'cancelled',
      'retry_wait',
    ]),
    attemptCount: z.number().int().nonnegative(),
    createdAt: z.string(),
    sentAt: z.string().nullable(),
  }),
});
export type AuthEmailResponse = z.infer<typeof authEmailResponseSchema>;
