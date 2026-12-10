import { env } from '../../config';

export type VerificationEmailPayload = {
  to: string;
  fullName: string;
  verifyUrl: string;
  expiresAt: Date;
};

export type PasswordResetEmailPayload = {
  to: string;
  fullName: string;
  resetUrl: string;
  expiresAt: Date;
};

export interface AuthEmailDispatcher {
  sendVerificationEmail(payload: VerificationEmailPayload): Promise<void>;
  sendPasswordResetEmail(payload: PasswordResetEmailPayload): Promise<void>;
}

async function postInternalAuthEmail(
  template: 'email_verification' | 'password_reset',
  payload: Record<string, unknown>,
): Promise<void> {
  if (!env.NOTIFICATION_API_URL) {
    return;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (env.NOTIFICATION_SERVICE_TOKEN) {
    headers['X-Service-Token'] = env.NOTIFICATION_SERVICE_TOKEN;
  }

  try {
    const response = await fetch(
      `${env.NOTIFICATION_API_URL.replace(/\/$/, '')}/internal/auth-emails`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ template, ...payload }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!response.ok) {
      console.warn(
        `[auth-email] Notification API returned ${response.status} for ${template}`,
      );
    }
  } catch {
    console.warn(
      `[auth-email] Failed to reach Notification API for ${template}`,
    );
  }
}

export function createAuthEmailDispatcher(): AuthEmailDispatcher {
  return {
    async sendVerificationEmail(payload) {
      await postInternalAuthEmail('email_verification', {
        to: payload.to,
        fullName: payload.fullName,
        verifyUrl: payload.verifyUrl,
        expiresAt: payload.expiresAt.toISOString(),
      });
    },

    async sendPasswordResetEmail(payload) {
      await postInternalAuthEmail('password_reset', {
        to: payload.to,
        fullName: payload.fullName,
        resetUrl: payload.resetUrl,
        expiresAt: payload.expiresAt.toISOString(),
      });
    },
  };
}
