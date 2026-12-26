import nodemailer from 'nodemailer';

export interface SmtpDeliveryOptions {
  host: string;
  port: number;
  from: string;
  username?: string;
  password?: string;
}

export function createSmtpTransport(options: SmtpDeliveryOptions) {
  const username = options.username?.trim() || '';
  const password = options.password || '';
  if (Boolean(username) !== Boolean(password)) {
    throw new Error('SMTP_USER and SMTP_PASSWORD must be configured together');
  }
  const local = ['localhost', '127.0.0.1', 'mailpit', '::1'].includes(
    options.host,
  );
  const secure = !local && options.port === 465;
  return nodemailer.createTransport({
    host: options.host,
    port: options.port,
    secure,
    ignoreTLS: local,
    requireTLS: !local && !secure,
    ...(username ? { auth: { user: username, pass: password } } : {}),
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
