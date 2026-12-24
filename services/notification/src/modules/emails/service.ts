import { createDecipheriv, createHash, randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import nodemailer from 'nodemailer';
import type { EnqueueNotificationEmail } from '@skycinema/contracts';
import { sealPayload } from '../demo-email/security';
import { renderNotificationEmail } from './templates';

export class NotificationEmailError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function hashNotificationRequest(
  callerService: string,
  payload: EnqueueNotificationEmail,
): string {
  return createHash('sha256')
    .update(JSON.stringify({ callerService, payload }))
    .digest('hex');
}

export function unsealPayload<T>(sealed: string, keyHex: string): T {
  const parsed = JSON.parse(sealed) as {
    iv: string;
    tag: string;
    data: string;
  };
  const decipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(keyHex, 'hex'),
    Buffer.from(parsed.iv, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(parsed.data, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(plain.toString('utf8')) as T;
}

export interface NotificationMailer {
  send(
    to: string,
    input: EnqueueNotificationEmail,
    messageId: string,
  ): Promise<string>;
}

export function createNotificationMailer(options: {
  host: string;
  port: number;
  from: string;
}): NotificationMailer {
  const LOCAL_SMTP_HOSTS = new Set([
    'localhost',
    '127.0.0.1',
    'mailpit',
    '::1',
  ]);
  const isLocalHost = LOCAL_SMTP_HOSTS.has(options.host);
  const secure = !isLocalHost && options.port === 465;
  const transporter = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    secure,
    ignoreTLS: isLocalHost,
    requireTLS: !isLocalHost && !secure,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  return {
    async send(to, input, messageId) {
      const rendered = await renderNotificationEmail(input);
      const info = await transporter.sendMail({
        from: options.from,
        to,
        messageId,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
        attachments: rendered.attachments,
      });
      if (!info.accepted?.length) {
        throw Object.assign(new Error('SMTP rejected message'), {
          code: 'EENVELOPE',
        });
      }
      return String(info.messageId);
    },
  };
}

export interface EnqueueJobResult {
  jobId: string;
  status:
    'pending' | 'sending' | 'sent' | 'failed' | 'cancelled' | 'retry_wait';
  idempotentReplay: boolean;
}

export type NotificationEmailService = ReturnType<
  typeof createNotificationEmailService
>;

export function createNotificationEmailService(options: {
  database: Knex;
  encryptionKey: string;
  mailer: NotificationMailer;
  now?: () => Date;
  payloadTtlMs?: number;
}) {
  const now = options.now ?? (() => new Date());
  const payloadTtlMs = options.payloadTtlMs ?? 7 * 24 * 60 * 60 * 1000;

  return {
    async enqueue(params: {
      callerService: string;
      idempotencyKey: string;
      request: EnqueueNotificationEmail;
    }): Promise<EnqueueJobResult> {
      const hash = hashNotificationRequest(
        params.callerService,
        params.request,
      );
      const existing = await options
        .database('notification_jobs')
        .where({
          caller_service: params.callerService,
          idempotency_key: params.idempotencyKey,
        })
        .first<{
          id: string;
          request_hash: string;
          status: EnqueueJobResult['status'];
        }>();

      if (existing) {
        if (existing.request_hash !== hash) {
          throw new NotificationEmailError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Idempotency-Key đã được dùng với nội dung khác.',
          );
        }
        return {
          jobId: existing.id,
          status: existing.status,
          idempotentReplay: true,
        };
      }

      const id = randomUUID();
      const at = now();
      const encrypted = sealPayload(params.request, options.encryptionKey);
      const inserted = await options
        .database('notification_jobs')
        .insert({
          id,
          caller_service: params.callerService,
          idempotency_key: params.idempotencyKey,
          request_hash: hash,
          template_key: params.request.templateKey,
          template_version: 1,
          recipient_email: params.request.recipientEmail,
          reference_type: params.request.referenceType,
          reference_id: params.request.referenceId,
          template_data_encrypted: encrypted,
          payload_key_version: 1,
          payload_expires_at: new Date(at.getTime() + payloadTtlMs),
          dispatch_mode: 'async',
          status: 'pending',
          attempt_count: 0,
          max_attempts: 3,
          next_attempt_at: at,
          created_at: at,
          updated_at: at,
        })
        .onConflict(['caller_service', 'idempotency_key'])
        .ignore()
        .returning(['id', 'status']);

      if (inserted.length > 0) {
        return {
          jobId: String(inserted[0].id),
          status: inserted[0].status as EnqueueJobResult['status'],
          idempotentReplay: false,
        };
      }

      const winner = await options
        .database('notification_jobs')
        .where({
          caller_service: params.callerService,
          idempotency_key: params.idempotencyKey,
        })
        .first<{
          id: string;
          request_hash: string;
          status: EnqueueJobResult['status'];
        }>();
      if (!winner) throw new Error('Missing notification job after conflict');
      if (winner.request_hash !== hash) {
        throw new NotificationEmailError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Idempotency-Key đã được dùng với nội dung khác.',
        );
      }
      return {
        jobId: winner.id,
        status: winner.status,
        idempotentReplay: true,
      };
    },

    /** Claims and dispatches one due job using `FOR UPDATE SKIP LOCKED`. */
    async processNextDueJob(): Promise<boolean> {
      const at = now();
      const leaseUntil = new Date(at.getTime() + 30_000);

      const claimed = await options.database.transaction(async (trx) => {
        const res = await trx.raw<{
          rows: Array<{
            id: string;
            status:
              | 'pending'
              | 'sending'
              | 'retry_wait'
              | 'sent'
              | 'failed'
              | 'cancelled';
            recipient_email: string;
            template_data_encrypted: string | null;
            attempt_count: number;
            max_attempts: number;
          }>;
        }>(
          `
          SELECT id, status, recipient_email, template_data_encrypted, attempt_count, max_attempts
          FROM notification_jobs
          WHERE dispatch_mode = 'async'
            AND (
              (status IN ('pending', 'retry_wait') AND next_attempt_at <= ?)
              OR (status = 'sending' AND locked_until <= ?)
            )
          ORDER BY COALESCE(next_attempt_at, locked_until, created_at) ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
          `,
          [at, at],
        );
        const job = res.rows[0];
        if (!job) return null;

        if (job.status === 'sending') {
          await trx('notification_attempts')
            .where({ job_id: job.id, status: 'sending' })
            .update({
              status: 'unknown',
              error_code: 'LEASE_EXPIRED',
              finished_at: at,
            });
        }

        if (job.attempt_count >= job.max_attempts) {
          await trx('notification_jobs').where({ id: job.id }).update({
            status: 'failed',
            locked_until: null,
            lease_token: null,
            last_error_code: 'RETRY_EXHAUSTED',
            template_data_encrypted: null,
            payload_key_version: null,
            next_attempt_at: null,
            updated_at: at,
          });
          return { kind: 'exhausted' as const };
        }

        const nextAttemptNo = job.attempt_count + 1;
        const leaseToken = randomUUID();
        await trx('notification_jobs').where({ id: job.id }).update({
          status: 'sending',
          attempt_count: nextAttemptNo,
          locked_until: leaseUntil,
          lease_token: leaseToken,
          updated_at: at,
        });
        const attemptId = randomUUID();
        await trx('notification_attempts').insert({
          id: attemptId,
          job_id: job.id,
          lease_token: leaseToken,
          attempt_no: nextAttemptNo,
          status: 'sending',
          started_at: at,
        });
        return {
          kind: 'claimed' as const,
          ...job,
          attemptId,
          attemptNo: nextAttemptNo,
          leaseToken,
        };
      });

      if (!claimed) return false;
      if (claimed.kind === 'exhausted') return true;

      try {
        if (!claimed.template_data_encrypted) {
          throw Object.assign(new Error('Missing encrypted payload'), {
            code: 'PAYLOAD_MISSING',
          });
        }
        const request = unsealPayload<EnqueueNotificationEmail>(
          claimed.template_data_encrypted,
          options.encryptionKey,
        );
        const smtpMessageId = await options.mailer.send(
          claimed.recipient_email,
          request,
          `<${claimed.id}@skycinema.local>`,
        );
        const finished = now();
        await options.database.transaction(async (trx) => {
          const changed = await trx('notification_jobs')
            .where({
              id: claimed.id,
              lease_token: claimed.leaseToken,
              status: 'sending',
            })
            .update({
              status: 'sent',
              sent_at: finished,
              locked_until: null,
              lease_token: null,
              last_error_code: null,
              template_data_encrypted: null,
              payload_key_version: null,
              updated_at: finished,
            })
            .returning('id');
          if (!changed.length) return;
          await trx('notification_attempts')
            .where({
              id: claimed.attemptId,
              lease_token: claimed.leaseToken,
              status: 'sending',
            })
            .update({
              status: 'accepted',
              smtp_message_id: smtpMessageId.slice(0, 255),
              finished_at: finished,
            });
        });
      } catch (err) {
        const finished = now();
        const errorCode = String(
          (err as { code?: string })?.code ?? 'SMTP_ERROR',
        ).slice(0, 64);
        const exhausted = claimed.attemptNo >= claimed.max_attempts;
        const nextDelayMs = Math.min(60_000, 1000 * 2 ** claimed.attemptNo);
        await options.database.transaction(async (trx) => {
          const changed = await trx('notification_jobs')
            .where({
              id: claimed.id,
              lease_token: claimed.leaseToken,
              status: 'sending',
            })
            .update({
              status: exhausted ? 'failed' : 'retry_wait',
              locked_until: null,
              lease_token: null,
              last_error_code: errorCode,
              next_attempt_at: exhausted
                ? null
                : new Date(finished.getTime() + nextDelayMs),
              ...(exhausted
                ? { template_data_encrypted: null, payload_key_version: null }
                : {}),
              updated_at: finished,
            })
            .returning('id');
          if (!changed.length) return;
          await trx('notification_attempts')
            .where({
              id: claimed.attemptId,
              lease_token: claimed.leaseToken,
              status: 'sending',
            })
            .update({
              status: 'rejected',
              error_code: errorCode,
              finished_at: finished,
            });
        });
      }

      return true;
    },
  };
}
