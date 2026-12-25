import { z } from 'zod';

export function isPaymentPreviewEnabled(
  env: { DEV?: boolean; VITE_ENABLE_PREVIEW?: string } = import.meta.env,
): boolean {
  return Boolean(env.DEV) || env.VITE_ENABLE_PREVIEW === 'true';
}

export const IS_PREVIEW_ENABLED = isPaymentPreviewEnabled();

export async function loadDemoPaymentPreview() {
  if (!IS_PREVIEW_ENABLED) return null;
  return import('./demo-payment');
}

export const PREVIEW_BOOKING_REF = 'SKY-DEMO-0001';
export const PREVIEW_STORAGE_KEY = 'skycinema.payment-preview.v1';
export const PREVIEW_DURATION_MS = 5 * 60_000;
export const previewStatusSchema = z.enum([
  'pending',
  'succeeded',
  'failed',
  'expired',
]);
export type PreviewStatus = z.infer<typeof previewStatusSchema>;
const snapshotSchema = z
  .object({
    version: z.literal(1),
    bookingRef: z.literal(PREVIEW_BOOKING_REF),
    status: previewStatusSchema,
    expiresAt: z.number().int().positive(),
  })
  .strict();
export type PreviewSnapshot = z.infer<typeof snapshotSchema>;

export const PREVIEW_BOOKING = {
  movieTitle: 'Mùa Hoa Đá',
  cinemaName: 'SkyCinema — Rạp mẫu',
  roomName: 'Phòng 01',
  startsAt: '2026-12-20T19:30:00+07:00',
  format: '2D · Phụ đề',
  seatCodes: ['D5', 'D6'],
  seatsAmountVnd: 240_000,
  comboName: '1 bắp lớn + 2 nước',
  combosAmountVnd: 65_000,
  totalVnd: 305_000,
} as const;

export const STATUS_LABELS: Record<PreviewStatus, string> = {
  pending: 'Chờ thanh toán',
  succeeded: 'Thành công',
  failed: 'Thất bại',
  expired: 'Hết hạn',
};

export function createPreview(
  now = Date.now(),
  status: PreviewStatus = 'pending',
): PreviewSnapshot {
  return {
    version: 1,
    bookingRef: PREVIEW_BOOKING_REF,
    status,
    expiresAt: now + PREVIEW_DURATION_MS,
  };
}

export function normalizePreview(
  snapshot: PreviewSnapshot,
  now: number,
): PreviewSnapshot {
  return snapshot.status === 'pending' && snapshot.expiresAt <= now
    ? { ...snapshot, status: 'expired' }
    : snapshot;
}

export function completePreview(
  snapshot: PreviewSnapshot,
  outcome: 'succeeded' | 'failed',
  now = Date.now(),
): PreviewSnapshot {
  const current = normalizePreview(snapshot, now);
  return current.status === 'pending'
    ? { ...current, status: outcome }
    : current;
}

export function parsePreview(
  value: unknown,
  now = Date.now(),
): PreviewSnapshot | null {
  const parsed = snapshotSchema.safeParse(value);
  return parsed.success ? normalizePreview(parsed.data, now) : null;
}

export function readPreview(
  storage: Pick<Storage, 'getItem'>,
  now = Date.now(),
): PreviewSnapshot | null {
  try {
    const raw = storage.getItem(PREVIEW_STORAGE_KEY);
    return parsePreview(raw ? JSON.parse(raw) : null, now);
  } catch {
    return null;
  }
}

export function formatCountdown(expiresAt: number, now: number) {
  const seconds = Math.max(
    0,
    Math.ceil(Math.min(PREVIEW_DURATION_MS, expiresAt - now) / 1000),
  );
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
