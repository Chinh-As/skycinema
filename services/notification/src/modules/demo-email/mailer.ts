import nodemailer from 'nodemailer';
import { renderDemoEmail } from './template';
export function createDemoMailer(options: {
  host: string;
  port: number;
  from: string;
}) {
  if (!['localhost', '127.0.0.1', 'mailpit', '::1'].includes(options.host))
    throw Error('Demo email only supports local Mailpit');
  const transporter = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    secure: false,
    ignoreTLS: true,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return async (email: string, fullName: string, messageId: string) => {
    const info = await transporter.sendMail({
      from: options.from,
      to: email,
      messageId,
      ...renderDemoEmail(fullName),
    });
    if (!info.accepted?.length)
      throw Object.assign(Error('SMTP rejected message'), {
        code: 'EENVELOPE',
      });
    return String(info.messageId);
  };
}
