import nodemailer from 'nodemailer';
import type { AuthEmailTemplate } from '@skycinema/contracts';
import { renderAuthEmail } from './template';

export type AuthEmailSendPayload = {
  template: AuthEmailTemplate;
  email: string;
  fullName: string;
  actionUrl: string;
  expiresAt: string;
  messageId: string;
};

export type AuthEmailSender = (
  payload: AuthEmailSendPayload,
) => Promise<string>;

export function createAuthEmailMailer(options: {
  host: string;
  port: number;
  from: string;
}): AuthEmailSender {
  const isLocalHost = ['localhost', '127.0.0.1', 'mailpit', '::1'].includes(
    options.host,
  );
  const transporter = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    secure: false,
    ignoreTLS: isLocalHost,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  return async (payload) => {
    const rendered = renderAuthEmail({
      template: payload.template,
      fullName: payload.fullName,
      actionUrl: payload.actionUrl,
      expiresAt: payload.expiresAt,
    });
    const info = await transporter.sendMail({
      from: options.from,
      to: payload.email,
      messageId: payload.messageId,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });
    if (!info.accepted?.length) {
      throw Object.assign(new Error('SMTP rejected message'), {
        code: 'EENVELOPE',
      });
    }
    return String(info.messageId);
  };
}
