import { env } from '../../config';

export class EmailDeliveryError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.status = status;
    this.code = code;
  }
}

export type VerificationEmailPayload = {
  userId: string;
  idempotencyKey: string;
  to: string;
  fullName: string;
  verifyUrl: string;
  expiresAt: Date;
};

export type PasswordResetEmailPayload = {
  userId: string;
  idempotencyKey: string;
  to: string;
  fullName: string;
  resetUrl: string;
  expiresAt: Date;
};

export interface AuthEmailDispatcher {
  sendVerificationEmail(payload: VerificationEmailPayload): Promise<void>;
  sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<void>;
}

export type AuthEmailDispatcherOptions = {
  apiUrl?: string;
  serviceToken?: string;
  fetchImpl?: typeof fetch;
};

export function createAuthEmailDispatcher(
  options: AuthEmailDispatcherOptions = {},
): AuthEmailDispatcher {
  const apiUrl = options.apiUrl ?? env.NOTIFICATION_API_URL;
  const serviceToken = options.serviceToken ?? env.NOTIFICATION_SERVICE_TOKEN;
  const fetchImpl = options.fetchImpl ?? fetch;

  async function postInternalAuthEmail(
    template: 'verify_email' | 'reset_password',
    payload: {
      userId: string;
      idempotencyKey: string;
      email: string;
      fullName: string;
      actionUrl: string;
      expiresAt: string;
    },
  ): Promise<void> {
    if (!apiUrl || !serviceToken) {
      throw new EmailDeliveryError(
        503,
        'EMAIL_SERVICE_UNAVAILABLE',
        'Dịch vụ gửi email chưa được cấu hình',
      );
    }

    let response: Response;
    try {
      response = await fetchImpl(
        `${apiUrl.replace(/\/$/, '')}/internal/auth-emails`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Service-Token': serviceToken,
            'Idempotency-Key': payload.idempotencyKey,
          },
          body: JSON.stringify({
            template,
            userId: payload.userId,
            email: payload.email,
            fullName: payload.fullName,
            actionUrl: payload.actionUrl,
            expiresAt: payload.expiresAt,
          }),
          signal: AbortSignal.timeout(5000),
        },
      );
    } catch {
      throw new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_FAILED',
        'Không thể kết nối tới dịch vụ gửi email. Vui lòng thử lại sau.',
      );
    }

    if (!response.ok) {
      throw new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_FAILED',
        'Không thể gửi email xác thực lúc này. Vui lòng thử lại sau.',
      );
    }
  }

  return {
    async sendVerificationEmail(payload) {
      await postInternalAuthEmail('verify_email', {
        userId: payload.userId,
        idempotencyKey: payload.idempotencyKey,
        email: payload.to,
        fullName: payload.fullName,
        actionUrl: payload.verifyUrl,
        expiresAt: payload.expiresAt.toISOString(),
      });
    },

    async sendPasswordResetEmail(payload) {
      await postInternalAuthEmail('reset_password', {
        userId: payload.userId,
        idempotencyKey: payload.idempotencyKey,
        email: payload.to,
        fullName: payload.fullName,
        actionUrl: payload.resetUrl,
        expiresAt: payload.expiresAt.toISOString(),
      });
    },
  };
}
