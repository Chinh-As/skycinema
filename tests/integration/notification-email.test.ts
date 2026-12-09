import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from 'vitest';
import knex from 'knex';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { createDemoEmailService } from '../../services/notification/src/modules/demo-email/service';
import { createDemoMailer } from '../../services/notification/src/modules/demo-email/mailer';
const connection =
  process.env.NOTIFICATION_TEST_DATABASE_URL ||
  'postgresql://sky_notification:local_notification_only@localhost:5543/sky_notification_test';
const url = new URL(connection);
if (
  !url.pathname.endsWith('_test') ||
  !['localhost', '127.0.0.1'].includes(url.hostname)
)
  throw Error('Integration suite only permits a local database ending _test');
const database = knex({ client: 'pg', connection, pool: { min: 0, max: 4 } });
const input = { email: 'demo@example.test', fullName: 'Nguyễn Trung Chính' };
const encryptionKey = 'ab'.repeat(32);
const migrationDir = resolve('services/notification/migrations');
beforeAll(async () => {
  await database.migrate.latest({
    directory: migrationDir,
    loadExtensions: ['.cjs'],
  });
});
beforeEach(async () => {
  await database.raw('TRUNCATE notification_attempts, notification_jobs');
});
afterAll(async () => {
  await database.destroy();
});
describe('Notification PostgreSQL/Mailpit integration', () => {
  it('sends Vietnamese email to actual Mailpit and persists accepted attempt', async () => {
    const service = createDemoEmailService({
      database,
      encryptionKey,
      sendMail: createDemoMailer({
        host: '127.0.0.1',
        port: 1025,
        from: 'no-reply@skycinema.test',
      }),
    });
    const result = await service.send(input, 'actual-mail-' + randomUUID());
    expect(result.response.data.status).toBe('sent');
    const job = await database('notification_jobs')
      .where({ id: result.response.data.id })
      .first();
    expect(job.template_data_encrypted).toBeNull();
    expect(job.sent_at).toBeTruthy();
    const attempt = await database('notification_attempts')
      .where({ job_id: job.id })
      .first();
    expect(attempt.status).toBe('accepted');
    expect(attempt.smtp_message_id).toContain(job.id);
  });
  it('never re-sends same key and request', async () => {
    const sendMail = vi.fn(async () => '<demo@local>');
    const service = createDemoEmailService({
      database,
      encryptionKey,
      sendMail,
    });
    const first = await service.send(input, 'repeat-001');
    const repeated = await service.send(input, 'repeat-001');
    expect(first.response.data.id).toBe(repeated.response.data.id);
    expect(repeated.fresh).toBe(false);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
  it('rejects key reuse with different request', async () => {
    const service = createDemoEmailService({
      database,
      encryptionKey,
      sendMail: async () => '<demo@local>',
    });
    await service.send(input, 'conflict-001');
    await expect(
      service.send({ ...input, fullName: 'Khác' }, 'conflict-001'),
    ).rejects.toMatchObject({ status: 409 });
  });
  it('claims one send under concurrent requests', async () => {
    const sendMail = vi.fn(async () => '<demo@local>');
    const service = createDemoEmailService({
      database,
      encryptionKey,
      sendMail,
    });
    const responses = await Promise.all([
      service.send(input, 'concurrent-001'),
      service.send(input, 'concurrent-001'),
    ]);
    expect(responses[0].response.data.id).toBe(responses[1].response.data.id);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(
      (await database('notification_attempts').count('* as total').first())
        ?.total,
    ).toBe('1');
  });
  it('records send rejection without leaking SMTP error', async () => {
    const service = createDemoEmailService({
      database,
      encryptionKey,
      sendMail: async () => {
        throw Object.assign(Error('secret SMTP details'), {
          code: 'EENVELOPE',
        });
      },
    });
    const result = await service.send(input, 'reject-001');
    expect(result.failed).toBe(true);
    expect(result.response.data.status).toBe('failed');
    const attempt = await database('notification_attempts').first();
    expect(attempt.status).toBe('rejected');
    expect(attempt.error_code).toBe('SMTP_REJECTED');
    expect(JSON.stringify(result)).not.toContain('secret');
  });
  it('records uncertain timeout and does not retry same key', async () => {
    const sendMail = vi.fn(async () => {
      throw Object.assign(Error('timeout'), { code: 'ETIMEDOUT' });
    });
    const service = createDemoEmailService({
      database,
      encryptionKey,
      sendMail,
    });
    await service.send(input, 'timeout-001');
    await service.send(input, 'timeout-001');
    expect((await database('notification_attempts').first()).status).toBe(
      'unknown',
    );
    expect(sendMail).toHaveBeenCalledTimes(1);
  });
  it('enforces status and attempt unique constraints in PostgreSQL', async () => {
    const service = createDemoEmailService({
      database,
      encryptionKey,
      sendMail: async () => '<demo@local>',
    });
    const result = await service.send(input, 'constraints-001');
    await expect(
      database('notification_jobs')
        .where({ id: result.response.data.id })
        .update({ status: 'invented' }),
    ).rejects.toMatchObject({ code: '23514' });
    const attempt = await database('notification_attempts').first();
    await expect(
      database('notification_attempts').insert({
        ...attempt,
        id: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: '23505' });
  });
  it('seed is inert and rerunnable without resetting existing job', async () => {
    const directory = resolve('services/notification/seeds');
    await database.seed.run({ directory, loadExtensions: ['.cjs'] });
    await database('notification_jobs')
      .where({ idempotency_key: 'seed-email-001' })
      .update({ last_error_code: 'KEEP_ME' });
    await database.seed.run({ directory, loadExtensions: ['.cjs'] });
    expect(
      (
        await database('notification_jobs')
          .where({ idempotency_key: 'seed-email-001' })
          .first()
      ).last_error_code,
    ).toBe('KEEP_ME');
    expect(
      (await database('notification_attempts').count('* as total').first())
        ?.total,
    ).toBe('0');
  });
  it('rolls back and recreates migrations in isolated test database', async () => {
    await database.migrate.rollback(
      { directory: migrationDir, loadExtensions: ['.cjs'] },
      true,
    );
    expect(await database.schema.hasTable('notification_jobs')).toBe(false);
    await database.migrate.latest({
      directory: migrationDir,
      loadExtensions: ['.cjs'],
    });
    expect(await database.schema.hasTable('notification_attempts')).toBe(true);
  });
});
