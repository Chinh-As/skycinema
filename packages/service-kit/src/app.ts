import { randomUUID } from 'node:crypto';
import express, {
  type ErrorRequestHandler,
  type Express,
  type Request,
  type Response,
} from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import { rateLimit, type Store } from 'express-rate-limit';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { Knex } from 'knex';
import { isAppError } from './errors';
import { createMetricsRegistry, type MetricsRegistry } from './metrics';
import { tracePropagationMiddleware } from './telemetry';

export interface BaseAppOptions {
  service: string;
  database: Knex;
  logLevel: string;
  corsOrigin: string;
  trustProxyHops: number;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  rateLimitStore?: Store;
  enableApiDocs?: boolean;
  openapi?: Record<string, unknown>;
  logRedactPaths?: string[];
  captureRawBody?: boolean;
  metricsToken?: string;
}

export interface ErrorMapperResult {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

export interface BaseAppHandle {
  app: Express;
  metrics: MetricsRegistry;
  isDraining: () => boolean;
  setDraining: (value: boolean) => void;
  finish: (options?: {
    mapError?: (err: unknown) => ErrorMapperResult | null;
  }) => Express;
}

const DEFAULT_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.headers["x-service-secret"]',
  'req.headers["x-service-token"]',
  'req.headers["x-payment-signature"]',
  'req.headers["x-metrics-token"]',
  'res.headers["set-cookie"]',
];

export function setPublicCacheHeaders(
  res: Response,
  maxAgeSeconds = 60,
  staleWhileRevalidateSeconds = 300,
) {
  res.setHeader(
    'Cache-Control',
    `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${staleWhileRevalidateSeconds}`,
  );
}

export function createBaseApp({
  service,
  database,
  logLevel,
  corsOrigin,
  trustProxyHops,
  rateLimitWindowMs,
  rateLimitMax,
  rateLimitStore,
  enableApiDocs = false,
  openapi,
  logRedactPaths = DEFAULT_REDACT_PATHS,
  captureRawBody = false,
  metricsToken,
}: BaseAppOptions): BaseAppHandle {
  const app = express();
  const metrics = createMetricsRegistry(service, database);
  let draining = false;

  app.disable('x-powered-by');
  app.set('trust proxy', trustProxyHops);
  app.use(
    pinoHttp({
      level: logLevel,
      genReqId: (req) => {
        const incoming = req.headers['x-request-id'];
        if (
          typeof incoming === 'string' &&
          incoming.length > 0 &&
          incoming.length <= 128
        ) {
          return incoming;
        }
        return randomUUID();
      },
      redact: logRedactPaths,
    }),
  );
  app.use(tracePropagationMiddleware());
  app.use((req, res, next) => {
    res.setHeader('X-Request-Id', String(req.id));
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(metrics.httpMetricsMiddleware());
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigin.split(',').map((v) => v.trim()),
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(
    express.json({
      limit: '100kb',
      ...(captureRawBody
        ? {
            verify: (req, _res, buf) => {
              (req as Request & { rawBody?: string }).rawBody =
                buf.toString('utf8');
            },
          }
        : {}),
    }),
  );
  app.use(cookieParser());
  app.use(
    '/api',
    rateLimit({
      windowMs: rateLimitWindowMs,
      limit: rateLimitMax,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      passOnStoreError: true,
      ...(rateLimitStore ? { store: rateLimitStore } : {}),
      handler: (req, res) => {
        res.status(429).json({
          error: { code: 'RATE_LIMITED', message: 'Quá nhiều yêu cầu' },
          requestId: String(req.id),
        });
      },
    }),
  );

  app.get('/api/v1/health', (_req, res) => {
    res.json({ data: { service, status: 'ok' } });
  });

  app.get('/api/v1/ready', async (req, res) => {
    if (draining) {
      res.status(503).json({
        error: { code: 'DRAINING', message: 'Dịch vụ đang ngừng nhận yêu cầu' },
        requestId: String(req.id),
      });
      return;
    }
    try {
      await database.raw('select 1');
      res.json({ data: { service, status: 'ready' } });
    } catch {
      res.status(503).json({
        error: { code: 'NOT_READY', message: 'CSDL chưa sẵn sàng' },
        requestId: String(req.id),
      });
    }
  });

  app.get('/metrics', async (req, res) => {
    if (metricsToken) {
      const provided = req.header('x-metrics-token');
      if (provided !== metricsToken) {
        res.status(401).json({
          error: { code: 'UNAUTHORIZED', message: 'Thiếu mã xác thực metrics' },
          requestId: String(req.id),
        });
        return;
      }
    }
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(await metrics.renderPrometheus());
  });

  if (enableApiDocs && openapi) {
    app.get('/openapi.json', (_req, res) => {
      res.json(openapi);
    });
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));
  }

  function finish(options?: {
    mapError?: (err: unknown) => ErrorMapperResult | null;
  }): Express {
    app.use((req, res) => {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy tài nguyên' },
        requestId: String(req.id),
      });
    });

    const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
      if (isAppError(err)) {
        res.status(err.status).json({
          error: {
            code: err.code,
            message: err.message,
            ...(err.details !== undefined ? { details: err.details } : {}),
          },
          requestId: String(req.id),
        });
        return;
      }
      const mapped = options?.mapError?.(err);
      if (mapped) {
        res.status(mapped.status).json({
          error: {
            code: mapped.code,
            message: mapped.message,
            ...(mapped.details !== undefined
              ? { details: mapped.details }
              : {}),
          },
          requestId: String(req.id),
        });
        return;
      }

      const rawErr = err as { type?: string } | null | undefined;
      const status =
        rawErr?.type === 'entity.too.large'
          ? 413
          : err instanceof SyntaxError
            ? 400
            : 500;
      req.log.error({ err, code: status }, 'Request failed');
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

  return {
    app,
    metrics,
    isDraining: () => draining,
    setDraining: (value) => {
      draining = value;
    },
    finish,
  };
}
