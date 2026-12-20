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
import { PAYMENT_LOG_REDACT_PATHS } from './logging';
import { db } from './db';
import { openapi } from './openapi';
import { createCallbackRouter } from './modules/callbacks/routes';
import { createPaymentCompletionService } from './modules/callbacks/service';
import { createPaymentRouter } from './modules/transactions/routes';
import { createPaymentService } from './modules/transactions/service';
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.use(
    pinoHttp({
      level: env.LOG_LEVEL,
      genReqId: () => randomUUID(),
      redact: PAYMENT_LOG_REDACT_PATHS,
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
    res.json({ data: { service: 'payment', status: 'ok' } });
  });
  app.get('/api/v1/ready', async (req, res) => {
    try {
      await db.raw('select 1');
      res.json({ data: { service: 'payment', status: 'ready' } });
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
  app.use(
    '/api/v1/payments/transactions',
    createPaymentRouter({
      secret: env.PAYMENT_SERVICE_SECRET,
      service: createPaymentService({
        database: db,
        frontendUrl: env.PAYMENT_FRONTEND_URL,
        maxAttempts: env.PAYMENT_CALLBACK_MAX_ATTEMPTS,
      }),
    }),
  );
  app.use(
    '/api/v1/payments',
    createCallbackRouter({
      secret: env.PAYMENT_SERVICE_SECRET,
      simulationEnabled: env.PAYMENT_SIMULATION_ENABLED === 'true',
      service: createPaymentCompletionService({
        database: db,
        maxAttempts: env.PAYMENT_CALLBACK_MAX_ATTEMPTS,
      }),
    }),
  );
  // Simulation remains internal only; no public checkout or automatic refund.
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
