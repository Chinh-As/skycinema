import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import type { DemoEmailRequest, DemoEmailResponse } from '@skycinema/contracts';
import { requestHash, sealPayload } from './security';
export class DemoEmailError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
interface Job {
  caller_service: string;
  template_key: string;
  idempotency_key: string;
  id: string;
  request_hash: string;
  status: DemoEmailResponse['data']['status'];
  attempt_count: number;
  created_at: Date | string;
  sent_at: Date | string | null;
}
const iso = (date: Date | string) => new Date(date).toISOString();
function dto(job: Job): DemoEmailResponse {
  return {
    data: {
      id: job.id,
      status: job.status,
      attemptCount: job.attempt_count,
      createdAt: iso(job.created_at),
      sentAt: job.sent_at ? iso(job.sent_at) : null,
    },
  };
}
export type DemoEmailService = ReturnType<typeof createDemoEmailService>;
export function createDemoEmailService(options: {
  database: Knex;
  encryptionKey: string;
  sendMail: (email: string, name: string, messageId: string) => Promise<string>;
}) {
  const { database } = options;
  return {
    async get(id: string) {
      const job = await database<Job>('notification_jobs')
        .where({ id, caller_service: 'local-demo', template_key: 'demo' })
        .first();
      return job ? dto(job) : null;
    },
    async send(input: DemoEmailRequest, key: string) {
      const id = randomUUID(),
        hash = requestHash(input.email, input.fullName),
        started = new Date();
      // Unique insert makes duplicate/concurrent HTTP requests share one job. No SMTP call inside a DB transaction.
      const claimed = await database.transaction(async (trx) => {
        const inserted = await trx('notification_jobs')
          .insert({
            id,
            caller_service: 'local-demo',
            idempotency_key: key,
            request_hash: hash,
            template_key: 'demo',
            recipient_email: input.email,
            reference_type: 'demo',
            reference_id: id,
            template_data_encrypted: sealPayload(
              { fullName: input.fullName },
              options.encryptionKey,
            ),
            payload_key_version: 1,
            payload_expires_at: new Date(started.getTime() + 15 * 60000),
            dispatch_mode: 'sync',
            status: 'sending',
            attempt_count: 1,
            max_attempts: 1,
            next_attempt_at: null,
            locked_until: new Date(started.getTime() + 30000),
          })
          .onConflict(['caller_service', 'idempotency_key'])
          .ignore()
          .returning('id');
        if (!inserted.length) {
          const old = await trx<Job>('notification_jobs')
            .where({ caller_service: 'local-demo', idempotency_key: key })
            .first();
          if (!old) throw Error('Missing idempotency record');
          if (old.request_hash !== hash)
            throw new DemoEmailError(
              409,
              'IDEMPOTENCY_CONFLICT',
              'Mã yêu cầu đã dùng với dữ liệu khác',
            );
          return { fresh: false, id: old.id };
        }
        await trx('notification_attempts').insert({
          id: randomUUID(),
          job_id: id,
          attempt_no: 1,
          status: 'sending',
          started_at: started,
        });
        return { fresh: true, id };
      });
      if (!claimed.fresh)
        return {
          fresh: false,
          failed: false,
          response: (await this.get(claimed.id))!,
        };
      let messageId: string | null = null,
        errorCode: string | null = null,
        attemptStatus = 'accepted';
      try {
        messageId = await options.sendMail(
          input.email,
          input.fullName,
          '<' + id + '@skycinema.local>',
        );
      } catch (error) {
        const raw =
          error && typeof error === 'object' && 'code' in error
            ? String(error.code)
            : '';
        errorCode = ['ETIMEDOUT', 'ESOCKET', 'ECONNECTION'].includes(raw)
          ? 'SMTP_UNCERTAIN'
          : 'SMTP_REJECTED';
        attemptStatus = errorCode === 'SMTP_UNCERTAIN' ? 'unknown' : 'rejected';
      }
      // If saving after SMTP fails, leave sending/lease for manual inspection; never silently resend.
      const finished = new Date();
      await database.transaction(async (trx) => {
        await trx('notification_attempts')
          .where({ job_id: id, attempt_no: 1 })
          .update({
            status: attemptStatus,
            smtp_message_id: messageId,
            error_code: errorCode,
            finished_at: finished,
          });
        await trx('notification_jobs')
          .where({ id })
          .update({
            status: errorCode ? 'failed' : 'sent',
            sent_at: errorCode ? null : finished,
            last_error_code: errorCode,
            locked_until: null,
            template_data_encrypted: null,
            payload_key_version: null,
            updated_at: finished,
          });
      });
      return {
        fresh: true,
        failed: Boolean(errorCode),
        response: (await this.get(id))!,
      };
    },
  };
}
