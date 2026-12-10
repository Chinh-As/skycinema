import { z } from 'zod';
export const demoEmailRequestSchema = z
  .object({
    email: z.string().trim().email().max(254),
    fullName: z.string().trim().min(1).max(120),
  })
  .strict();
export type DemoEmailRequest = z.infer<typeof demoEmailRequestSchema>;
export const demoEmailHeadersSchema = z.object({
  'idempotency-key': z.string().regex(/^[A-Za-z0-9_-]{8,128}$/),
});
export const demoEmailResponseSchema = z.object({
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
export type DemoEmailResponse = z.infer<typeof demoEmailResponseSchema>;
