import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { randomUUID } from 'node:crypto';
import swaggerUi from 'swagger-ui-express';
import { env } from './config';
import { db } from './db';
import { openapi } from './openapi';
import { createDemoEmailRouter } from './modules/demo-email/routes';
import { createDemoEmailService } from './modules/demo-email/service';
import { createDemoMailer } from './modules/demo-email/mailer';
import { createAuthEmailRouter } from './modules/auth-email/routes';
import { createAuthEmailService } from './modules/auth-email/service';
import { createAuthEmailMailer } from './modules/auth-email/mailer';
export function createApp(options?: { authEmailRouter?: express.Router }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(
    pinoHttp({
      level: env.LOG_LEVEL,
      genReqId: () => randomUUID(),
      redact: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-api-key"]',
        'req.headers["x-service-token"]',
        'res.headers["set-cookie"]',
      ],
    }),
  );
  app.use((req, res, next) => {
    res.setHeader('X-Request-Id', String(req.id));
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((v) => v.trim()),
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(
    '/api',
    rateLimit({
      windowMs: 60000,
      limit: 120,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (req, res) => {
        res.status(429).json({
          error: { code: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu' },
          requestId: String(req.id),
        });
      },
    }),
  );
  app.get('/api/v1/health', (_req, res) => {
    res.json({ data: { service: 'notification', status: 'ok' } });
  });
  app.get('/api/v1/ready', async (req, res) => {
    try {
      await db.raw('select 1');
      res.json({ data: { service: 'notification', status: 'ready' } });
    } catch {
      res.status(503).json({
        error: { code: 'NOT_READY', message: 'CSDL chưa sẵn sàng' },
        requestId: String(req.id),
      });
    }
  });
  app.get('/openapi.json', (_req, res) => {
    res.json(openapi);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));
  if (env.DEMO_EMAIL_ENABLED === 'true')
    app.use(
      '/api/v1/demo-emails',
      createDemoEmailRouter({
        enabled: true,
        apiKey: env.DEMO_EMAIL_API_KEY,
        service: createDemoEmailService({
          database: db,
          encryptionKey: env.DEMO_PAYLOAD_KEY,
          sendMail: createDemoMailer({
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            from: env.SMTP_FROM,
          }),
        }),
      }),
    );
  const authEncryptionKey =
    env.NOTIFICATION_PAYLOAD_KEY || env.DEMO_PAYLOAD_KEY;
  const authEmailRouter =
    options?.authEmailRouter ??
    createAuthEmailRouter({
      serviceToken: env.NOTIFICATION_SERVICE_TOKEN,
      service:
        env.NOTIFICATION_SERVICE_TOKEN &&
        /^[a-f0-9]{64}$/i.test(authEncryptionKey)
          ? createAuthEmailService({
              database: db,
              encryptionKey: authEncryptionKey,
              sendMail: createAuthEmailMailer({
                host: env.SMTP_HOST,
                port: env.SMTP_PORT,
                from: env.SMTP_FROM,
              }),
            })
          : null,
    });
  app.use('/api/v1/internal/auth-emails', authEmailRouter);
  // Booking ticket/cancellation mail templates remain pending team agreement.
  app.use((req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Không tìm thấy tài nguyên' },
      requestId: String(req.id),
    });
  });
  const errorHandler: express.ErrorRequestHandler = (err, req, res, _next) => {
    const status =
      err?.type === 'entity.too.large'
        ? 413
        : err instanceof SyntaxError
          ? 400
          : 500;
    req.log.error({ code: status }, 'Request failed');
    res.status(status).json({
      error: {
        code:
          status === 500
            ? 'INTERNAL_ERROR'
            : status === 413
              ? 'BODY_TOO_LARGE'
              : 'INVALID_JSON',
        message: status === 500 ? 'Lỗi hệ thống' : 'Yêu cầu không hợp lệ',
      },
      requestId: String(req.id),
    });
  };
  app.use(errorHandler);
  return app;
}
