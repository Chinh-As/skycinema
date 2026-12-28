import { serviceRequestHeaders } from '@skycinema/service-kit';
import { env } from '../../config';

export class EmailDeliveryError extends Error {
  readonly status: number;
  readonly code: string;
  readonly deliveryUncertain: boolean;

  constructor(
    status: number,
    code: string,
    message: string,
    options?: { deliveryUncertain?: boolean },
  ) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.status = status;
    this.code = code;
    this.deliveryUncertain = options?.deliveryUncertain ?? true;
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
  timeoutMs?: number;
};

async function readDeliveryUncertainFlag(
  response: Response,
): Promise<boolean | undefined> {
  try {
    const body = (await response.json()) as {
      error?: { details?: { deliveryUncertain?: unknown } };
    };
    const flag = body?.error?.details?.deliveryUncertain;
    return typeof flag === 'boolean' ? flag : undefined;
  } catch {
    return undefined;
  }
}

export function createAuthEmailDispatcher(
  options: AuthEmailDispatcherOptions = {},
): AuthEmailDispatcher {
  const apiUrl = options.apiUrl ?? env.NOTIFICATION_API_URL;
  const serviceToken = options.serviceToken ?? env.NOTIFICATION_SERVICE_TOKEN;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 12000;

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
        { deliveryUncertain: false },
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
            ...(await serviceRequestHeaders('notification', 'auth-email:send')),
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
          signal: AbortSignal.timeout(timeoutMs),
        },
      );
    } catch {
      throw new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_UNCERTAIN',
        'Chưa xác nhận được trạng thái gửi email. Vui lòng kiểm tra hộp thư hoặc dùng chức năng gửi lại email xác thực.',
        { deliveryUncertain: true },
      );
    }

    if (!response.ok) {
      const parsedDeliveryUncertain = await readDeliveryUncertainFlag(response);
      const definitelyNotSent =
        [400, 401, 403, 404, 409, 503].includes(response.status) ||
        (response.status === 502 && parsedDeliveryUncertain === false);

      if (definitelyNotSent) {
        if (response.status === 503) {
          throw new EmailDeliveryError(
            503,
            'EMAIL_SERVICE_UNAVAILABLE',
            'Dịch vụ gửi email chưa sẵn sàng. Vui lòng thử lại sau.',
            { deliveryUncertain: false },
          );
        }
        throw new EmailDeliveryError(
          502,
          'EMAIL_DELIVERY_FAILED',
          'Không thể gửi email xác thực lúc này. Vui lòng thử lại sau.',
          { deliveryUncertain: false },
        );
      }

      throw new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_UNCERTAIN',
        'Chưa xác nhận được trạng thái gửi email. Vui lòng kiểm tra hộp thư hoặc dùng chức năng gửi lại email xác thực.',
        { deliveryUncertain: true },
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
