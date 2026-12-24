import { describe, expect, it, vi } from 'vitest';
import type { Knex } from 'knex';

process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';

function createFakeDb(count: string) {
  const where = vi.fn().mockReturnThis();
  const whereIn = vi.fn().mockReturnThis();
  const first = vi.fn().mockResolvedValue({ count });
  const countFn = vi.fn().mockReturnValue({ first });
  const query = { where, whereIn, count: countFn };
  const database = vi.fn().mockReturnValue(query);
  return { database, where, whereIn, countFn, first };
}

describe('Prometheus queue-depth gauges', () => {
  it('collects payment webhook queue depth using delivery_status', async () => {
    const { collectPaymentWebhookQueueDepth } =
      await import('../services/payment/src/app');
    const fake = createFakeDb('4');

    const samples = await collectPaymentWebhookQueueDepth(
      fake.database as unknown as Knex,
    );

    expect(fake.database).toHaveBeenCalledWith('payment_webhook_events');
    expect(fake.whereIn).toHaveBeenCalledWith('delivery_status', [
      'pending',
      'retry_wait',
    ]);
    expect(samples).toEqual([
      { name: 'payment_webhook_queue_depth', value: 4 },
    ]);
  }, 15_000);

  it('collects notification job queue depth using status', async () => {
    const { collectNotificationJobQueueDepth } =
      await import('../services/notification/src/app');
    const fake = createFakeDb('3');

    const samples = await collectNotificationJobQueueDepth(
      fake.database as unknown as Knex,
    );

    expect(fake.database).toHaveBeenCalledWith('notification_jobs');
    expect(fake.where).toHaveBeenCalledWith('dispatch_mode', 'async');
    expect(fake.whereIn).toHaveBeenCalledWith('status', [
      'pending',
      'retry_wait',
    ]);
    expect(samples).toEqual([
      { name: 'notification_job_queue_depth', value: 3 },
    ]);
  }, 15_000);
});
