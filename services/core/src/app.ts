import express from 'express';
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
  createGoogleOAuthProvider,
  createKnexAuthRepository,
  createUsersRouter,
  type AuthEmailDispatcher,
  type AuthRepository,
  type GoogleOAuthProvider,
} from './modules/auth';
import { isBookingsError } from './modules/bookings/bookings.errors';
import {
  PgBookingsRepository,
  type BookingsRepository,
} from './modules/bookings/bookings.repository';
import { BookingsService } from './modules/bookings/bookings.service';
import { createBookingsRouter } from './modules/bookings/bookings.router';
import {
  createDefaultSeatLayoutProvider,
  type SeatLayoutProvider,
} from './modules/bookings/seat-layout-provider';
import {
  createDefaultComboCatalogProvider,
  KnexComboCatalogProvider,
  type ComboCatalogProvider,
} from './modules/bookings/combo-catalog-provider';
import {
  HttpPaymentServiceClient,
  type PaymentServiceClient,
} from './modules/bookings/payment-client';
import { createSchedulingRouter } from './modules/cinemas/scheduling.router';
import { createCinemasRepository } from './modules/cinemas/cinemas.repository';
import { cinemaShowtimeLayoutParamsSchema } from '@skycinema/contracts';
import {
  createCinemasRouter,
  createShowtimeLayoutRouter,
} from './modules/cinemas/cinemas.router';
import {
  createAdminMoviesRouter,
  createMoviesRouter,
} from './modules/movies/movies.router';
import type { AssistantModel } from './modules/assistant/assistant.model';
import { createAssistantRouter } from './modules/assistant/assistant.router';
import { createGeminiModel } from './modules/assistant/gemini-model';

export interface CreateAppOptions {
  database?: Knex;
  authRepository?: AuthRepository;
  authEmailDispatcher?: AuthEmailDispatcher;
  googleOAuthProvider?: GoogleOAuthProvider;
  bookingsRepository?: BookingsRepository;
  seatLayoutProvider?: SeatLayoutProvider;
  comboCatalogProvider?: ComboCatalogProvider;
  paymentServiceClient?: PaymentServiceClient;
  paymentCallbackSecret?: string;
  lookupRateLimitMax?: number;
  assistantModel?: AssistantModel | null;
}

function createDefaultAssistantModel() {
  return env.GEMINI_API_KEY
    ? createGeminiModel({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL })
    : null;
}

export function createApp({
  database = db,
  authRepository,
  authEmailDispatcher,
  googleOAuthProvider,
  bookingsRepository,
  seatLayoutProvider,
  comboCatalogProvider,
  paymentServiceClient,
  paymentCallbackSecret,
  lookupRateLimitMax,
  assistantModel = createDefaultAssistantModel(),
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
  app.use(
    express.json({
      limit: '100kb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody =
          buf.toString('utf8');
      },
    }),
  );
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
  const resolvedGoogleOAuth =
    googleOAuthProvider ?? createGoogleOAuthProvider();
  app.use(
    '/api/v1/auth',
    createAuthRouter(
      resolvedAuthRepo,
      resolvedEmailDispatcher,
      resolvedGoogleOAuth,
    ),
  );
  app.use(
    '/api/v1/users',
    createUsersRouter(
      resolvedAuthRepo,
      resolvedEmailDispatcher,
      resolvedGoogleOAuth,
    ),
  );
  app.use('/api/v1/admin/users', createAdminUsersRouter(resolvedAuthRepo));
  app.use('/api/v1/cinemas', createCinemasRouter(database));
  app.use('/api/v1/showtimes', createShowtimeLayoutRouter(database));
  app.use('/api/v1', createMoviesRouter(database));
  app.use('/api/v1/admin', createAdminMoviesRouter(database));
  app.use('/api/v1/assistant', createAssistantRouter(database, assistantModel));

  app.use('/api/v1', createSchedulingRouter(database));
  const resolvedBookingsRepository =
    bookingsRepository ?? new PgBookingsRepository(database);
  const fallback = createDefaultSeatLayoutProvider(env.CINEMAS_API_BASE_URL);
  const cinemas = createCinemasRepository(database);
  const resolvedSeatLayoutProvider: SeatLayoutProvider = seatLayoutProvider ?? {
    async getShowtimeLayout(showtimeId) {
      if (
        env.CINEMAS_API_BASE_URL ||
        !cinemaShowtimeLayoutParamsSchema.safeParse({ showtimeId }).success
      )
        return fallback.getShowtimeLayout(showtimeId);
      const layout = await cinemas.getShowtimeSeatLayout(showtimeId);
      return layout ? { layout, source: 'cinemas_api' } : null;
    },
  };
  const resolvedComboCatalogProvider =
    comboCatalogProvider ??
    (env.CINEMAS_API_BASE_URL
      ? createDefaultComboCatalogProvider(env.CINEMAS_API_BASE_URL)
      : new KnexComboCatalogProvider(database));
  const resolvedPaymentServiceClient =
    paymentServiceClient ??
    new HttpPaymentServiceClient({
      baseUrl: env.PAYMENT_API_BASE_URL,
      secret: env.PAYMENT_SERVICE_SECRET,
      timeoutMs: env.PAYMENT_REQUEST_TIMEOUT_MS,
    });
  const bookingsService = new BookingsService(
    resolvedBookingsRepository,
    resolvedSeatLayoutProvider,
    resolvedComboCatalogProvider,
    resolvedPaymentServiceClient,
    paymentCallbackSecret ?? env.PAYMENT_CALLBACK_SECRET,
  );
  app.use(
    '/api/v1',
    createBookingsRouter(bookingsService, {
      lookupRateLimitMax: lookupRateLimitMax ?? env.LOOKUP_RATE_LIMIT_MAX,
    }),
  );
  app.use((req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Không tìm thấy tài nguyên' },
      requestId: String(req.id),
    });
  });

  const errorHandler: express.ErrorRequestHandler = (err, req, res, _next) => {
    if (isBookingsError(err)) {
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
