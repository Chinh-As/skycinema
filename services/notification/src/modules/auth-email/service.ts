import { createHash, randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import type { AuthEmailRequest, AuthEmailResponse } from '@skycinema/contracts';
import { sealPayload } from '../demo-email/security';
import type { AuthEmailSender } from './mailer';

export class AuthEmailError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AuthEmailError';
  }
}

interface NotificationJobRow {
  id: string;
  caller_service: string;
  template_key: string;
  idempotency_key: string;
  request_hash: string;
  status: AuthEmailResponse['data']['status'];
  last_error_code: string | null;
  attempt_count: number;
  created_at: Date | string;
  sent_at: Date | string | null;
}

function toIso(date: Date | string): string {
  return new Date(date).toISOString();
}

function toDto(job: NotificationJobRow): AuthEmailResponse {
  return {
    data: {
      id: job.id,
      status: job.status,
      attemptCount: job.attempt_count,
      createdAt: toIso(job.created_at),
      sentAt: job.sent_at ? toIso(job.sent_at) : null,
    },
  };
}

export function authEmailRequestHash(input: AuthEmailRequest): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        template: input.template,
        userId: input.userId,
        email: input.email.trim().toLowerCase(),
        fullName: input.fullName.trim(),
        actionUrl: input.actionUrl,
        expiresAt: input.expiresAt,
      }),
    )
    .digest('hex');
}

export type AuthEmailService = ReturnType<typeof createAuthEmailService>;

export function createAuthEmailService(options: {
  database: Knex;
  encryptionKey: string;
  sendMail: AuthEmailSender;
}) {
  const { database } = options;

  return {
    async get(id: string): Promise<AuthEmailResponse | null> {
      const job = await database<NotificationJobRow>('notification_jobs')
        .where({ id, caller_service: 'core' })
        .first();
      return job ? toDto(job) : null;
    },

    async send(input: AuthEmailRequest, idempotencyKey: string) {
      const id = randomUUID();
      const normalizedEmail = input.email.trim().toLowerCase();
      const hash = authEmailRequestHash(input);
      const started = new Date();

      const claimed = await database.transaction(async (trx) => {
        const inserted = await trx('notification_jobs')
          .insert({
            id,
            caller_service: 'core',
            idempotency_key: idempotencyKey,
            request_hash: hash,
            template_key: input.template,
            recipient_email: normalizedEmail,
            reference_type: 'user',
            reference_id: input.userId,
            template_data_encrypted: sealPayload(
              {
                fullName: input.fullName,
                actionUrl: input.actionUrl,
                expiresAt: input.expiresAt,
              },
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
          const existing = await trx<NotificationJobRow>('notification_jobs')
            .where({ caller_service: 'core', idempotency_key: idempotencyKey })
            .first();
          if (!existing) {
            throw new Error('Missing idempotency record');
          }
          if (existing.request_hash !== hash) {
            throw new AuthEmailError(
              409,
              'IDEMPOTENCY_CONFLICT',
              'Idempotency-Key đã được dùng với nội dung khác',
            );
          }
          return { fresh: false as const, job: existing };
        }

        await trx('notification_attempts').insert({
          id: randomUUID(),
          job_id: id,
          attempt_no: 1,
          status: 'sending',
          started_at: started,
        });

        return { fresh: true as const, id };
      });

      if (!claimed.fresh) {
        const failed = claimed.job.status === 'failed';
        return {
          fresh: false,
          failed,
          deliveryUncertain: failed
            ? claimed.job.last_error_code !== 'SMTP_REJECTED'
            : false,
          response: toDto(claimed.job),
        };
      }

      let messageId: string | null = null;
      let errorCode: string | null = null;
      let attemptStatus: 'accepted' | 'rejected' | 'unknown' = 'accepted';

      try {
        messageId = await options.sendMail({
          template: input.template,
          email: normalizedEmail,
          fullName: input.fullName,
          actionUrl: input.actionUrl,
          expiresAt: input.expiresAt,
          messageId: `<${id}@skycinema.local>`,
        });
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
        deliveryUncertain: errorCode === 'SMTP_UNCERTAIN',
        response: (await this.get(id))!,
      };
    },
  };
}
