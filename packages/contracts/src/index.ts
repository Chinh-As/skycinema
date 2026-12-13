import { z } from 'zod';
export * from './auth';
export * from './auth-email';
export * from './cinemas';
export const healthSchema = z.object({
  data: z.object({ service: z.string(), status: z.literal('ok') }),
});
export type HealthResponse = z.infer<typeof healthSchema>;
export const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
  requestId: z.string(),
});

export * from './demo-email';

export * from './payment';
