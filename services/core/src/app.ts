import express, { type RequestHandler } from 'express';
import type { Knex } from 'knex';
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
import {
  createAdminUsersRouter,
  createAuthEmailDispatcher,
  createAuthRouter,
  createKnexAuthRepository,
  createUsersRouter,
  type AuthEmailDispatcher,
  type AuthRepository,
} from './modules/auth';
import { createCinemasDevAccess } from './modules/cinemas/cinemas-access';
import {
  createCinemasRouter,
  createShowtimeLayoutRouter,
} from './modules/cinemas/cinemas.router';

export type CreateAppOptions = {
  database?: Knex;
  authorizeCinemas?: RequestHandler;
  authRepository?: AuthRepository;
  authEmailDispatcher?: AuthEmailDispatcher;
};

export function createApp({
  database = db,
  authorizeCinemas = createCinemasDevAccess(
    env.NODE_ENV === 'development' ? env.CINEMAS_DEV_TOKEN : undefined,
  ),
  authRepository,
  authEmailDispatcher,
}: CreateAppOptions = {}) {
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
    res.json({ data: { service: 'core', status: 'ok' } });
  });
  app.get('/api/v1/ready', async (req, res) => {
    try {
      await database.raw('select 1');
      res.json({ data: { service: 'core', status: 'ready' } });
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
  const resolvedAuthRepo = authRepository ?? createKnexAuthRepository(database);
  const resolvedEmailDispatcher =
    authEmailDispatcher ?? createAuthEmailDispatcher();
  app.use(
    '/api/v1/auth',
    createAuthRouter(resolvedAuthRepo, resolvedEmailDispatcher),
  );
  app.use(
    '/api/v1/users',
    createUsersRouter(resolvedAuthRepo, resolvedEmailDispatcher),
  );
  app.use('/api/v1/admin/users', createAdminUsersRouter(resolvedAuthRepo));
  app.use('/api/v1/cinemas', createCinemasRouter(database, authorizeCinemas));
  app.use('/api/v1/showtimes', createShowtimeLayoutRouter(database));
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
