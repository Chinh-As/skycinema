import { serviceRequestHeaders } from '@skycinema/service-kit';
import {
  enqueueNotificationEmailResponseSchema,
  type EnqueueNotificationEmail,
  type EnqueueNotificationEmailResponse,
} from '@skycinema/contracts';

export interface NotificationServiceClient {
  enqueueEmail(params: {
    idempotencyKey: string;
    requestId?: string;
    payload: EnqueueNotificationEmail;
  }): Promise<EnqueueNotificationEmailResponse['data']>;
}

export class HttpNotificationServiceClient implements NotificationServiceClient {
  private readonly baseUrl: string;
  private readonly secret: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: {
    baseUrl?: string;
    secret?: string;
    timeoutMs?: number;
    fetchFn?: typeof fetch;
  }) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
    this.secret = options.secret ?? '';
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async enqueueEmail(params: {
    idempotencyKey: string;
    requestId?: string;
    payload: EnqueueNotificationEmail;
  }): Promise<EnqueueNotificationEmailResponse['data']> {
    if (!this.baseUrl || this.secret.length < 32) {
      const err = new Error('NOTIFICATION_NOT_CONFIGURED');
      throw err;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Service-Secret': this.secret,
      'Idempotency-Key': params.idempotencyKey,
      'X-Caller-Service': 'core',
      ...(await serviceRequestHeaders('notification', 'notifications:enqueue')),
    };
    if (params.requestId) {
      headers['X-Request-Id'] = params.requestId;
    }

    const response = await this.fetchFn(
      `${this.baseUrl}/api/v1/notifications/emails`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(params.payload),
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );

    if (!response.ok) {
      throw new Error(`NOTIFICATION_HTTP_${response.status}`);
    }

    const json: unknown = await response.json();
    return enqueueNotificationEmailResponseSchema.parse(json).data;
  }
}
