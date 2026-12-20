import { beforeAll, beforeEach, afterAll, describe, it, expect } from 'vitest';
import knex from 'knex';
import { resolve } from 'node:path';
import { paymentTransactionResponseSchema } from '@skycinema/contracts';
import { createPaymentService } from '../../services/payment/src/modules/transactions/service';
const connection =
  process.env.PAYMENT_TEST_DATABASE_URL ||
  'postgresql://sky_payment:local_payment_only@localhost:5542/sky_payment_test';
const url = new URL(connection);
if (
  !url.pathname.endsWith('_test') ||
  !['localhost', '127.0.0.1'].includes(url.hostname)
)
  throw Error('Only local _test database is permitted');
const database = knex({ client: 'pg', connection, pool: { min: 0, max: 5 } }),
  directory = resolve('services/payment/migrations');
let clock = new Date();
const service = createPaymentService({
  database,
  frontendUrl: 'http://localhost:8080',
  now: () => clock,
});
const payload = () => ({
  bookingRef: 'SKC-DEMO-0001',
  amountVnd: 305000,
  currency: 'VND' as const,
  expiresAtIso: new Date(clock.getTime() + 240000).toISOString(),
  description: '2 ghe va combo',
  idempotencyKey: 'tx-init:SKC-DEMO-0001',
});
beforeAll(async () => {
  await database.migrate.latest({ directory, loadExtensions: ['.cjs'] });
});
beforeEach(async () => {
  clock = new Date();
  await database.raw(
    'TRUNCATE payment_webhook_attempts, payment_webhook_events, payment_refunds, payment_transactions',
  );
});
afterAll(async () => {
  await database.destroy();
});
describe('Payment PostgreSQL integration', () => {
  it('creates pending transaction matching supplied contract and checkout bookingRef query', async () => {
    const result = await service.create(payload());
    expect(result.fresh).toBe(true);
    const parsed = paymentTransactionResponseSchema.parse(result.response);
    expect(parsed.data.status).toBe('pending');
    expect(
      new URL(parsed.data.checkoutUrl).searchParams.get('bookingRef'),
    ).toBe(parsed.data.bookingRef);
    expect((await database('payment_transactions').first()).description).toBe(
      '2 ghe va combo',
    );
  });
  it('replays same key without a second row', async () => {
    const input = payload(),
      first = await service.create(input),
      second = await service.create(input);
    expect(second.fresh).toBe(false);
    expect(second.response.data.paymentTransactionId).toBe(
      first.response.data.paymentTransactionId,
    );
    expect(
      (await database('payment_transactions').count('* as total').first())
        ?.total,
    ).toBe('1');
  });
  it('rejects changed body with same key', async () => {
    const input = payload();
    await service.create(input);
    await expect(
      service.create({ ...input, amountVnd: 1 }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it('handles simultaneous duplicate requests', async () => {
    const input = payload();
    const results = await Promise.all([
      service.create(input),
      service.create(input),
      service.create(input),
    ]);
    expect(
      new Set(results.map((x) => x.response.data.paymentTransactionId)).size,
    ).toBe(1);
    expect(results.filter((x) => x.fresh)).toHaveLength(1);
  });
  it('rejects expired or overlong expiry', async () => {
    const input = payload();
    await expect(
      service.create({
        ...input,
        expiresAtIso: new Date(clock.getTime() - 1).toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PAYMENT_EXPIRY' });
    await expect(
      service.create({
        ...input,
        expiresAtIso: new Date(clock.getTime() + 360000).toISOString(),
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('expires pending record on lookup and replay after deadline', async () => {
    const input = payload(),
      first = await service.create(input);
    clock = new Date(clock.getTime() + 300000);
    expect(
      (await service.get(first.response.data.paymentTransactionId))?.data
        .status,
    ).toBe('expired');
    expect((await service.create(input)).response.data.status).toBe('expired');
    expect(
      await database('payment_webhook_events').select('event_type'),
    ).toEqual([{ event_type: 'payment.expired' }]);
    expect(
      (await database('payment_transactions').first()).completed_at,
    ).toBeTruthy();
  });
  it('database rejects invalid amount/status and does not create callback events', async () => {
    const result = await service.create(payload());
    await expect(
      database('payment_transactions')
        .where({ id: result.response.data.paymentTransactionId })
        .update({ amount_vnd: 0 }),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      database('payment_transactions')
        .where({ id: result.response.data.paymentTransactionId })
        .update({ status: 'invented' }),
    ).rejects.toMatchObject({ code: '23514' });
    expect(
      (await database('payment_webhook_events').count('* as total').first())
        ?.total,
    ).toBe('0');
  });
  it('seed can rerun without resetting an existing demo row', async () => {
    const seedDirectory = resolve('services/payment/seeds');
    await database.seed.run({
      directory: seedDirectory,
      loadExtensions: ['.cjs'],
    });
    await database('payment_transactions')
      .where({ idempotency_key: 'seed-payment-1' })
      .update({ description: 'KEEP_ME' });
    await database.seed.run({
      directory: seedDirectory,
      loadExtensions: ['.cjs'],
    });
    expect(
      (
        await database('payment_transactions')
          .where({ idempotency_key: 'seed-payment-1' })
          .first()
      ).description,
    ).toBe('KEEP_ME');
    expect(
      (await database('payment_transactions').count('* as total').first())
        ?.total,
    ).toBe('3');
  });
  it('rolls back and reapplies migrations on isolated DB', async () => {
    await database.migrate.rollback(
      { directory, loadExtensions: ['.cjs'] },
      true,
    );
    expect(await database.schema.hasTable('payment_transactions')).toBe(false);
    await database.migrate.latest({ directory, loadExtensions: ['.cjs'] });
    expect(await database.schema.hasTable('payment_refunds')).toBe(true);
    expect(await database.schema.hasTable('payment_webhook_events')).toBe(true);
  });
});
