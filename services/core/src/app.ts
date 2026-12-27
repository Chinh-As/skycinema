import type { Knex } from 'knex';
import {
  createBaseApp,
  createManagedRedisRateLimit,
} from '@skycinema/service-kit';
import { cinemaShowtimeLayoutParamsSchema } from '@skycinema/contracts';
import { env } from './config';
import { db } from './db';
import { openapi } from './openapi';
import {
  createAdminUsersRouter,
  createAuthEmailDispatcher,
  createAuthRouter,
  createGoogleOAuthProvider,
  createKnexAuthRepository,
  createOptionalCurrentAccess,
  createRequireCurrentAccess,
  createUsersRouter,
  type AuthEmailDispatcher,
  type AuthRepository,
  type GoogleOAuthProvider,
} from './modules/auth';
import { createKnexReportsRepository } from './modules/reports/reports.repository';
import { createReportsRouter } from './modules/reports/reports.router';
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
import { createShareRouter } from './modules/share/share.router';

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
  seatEventBus?: import('./modules/bookings/seat-stream').SeatEventBus;
  onRedisError?: (err: unknown) => void;
  enableRedisRateLimit?: boolean;
}

function createDefaultAssistantModel() {
  return env.GEMINI_API_KEY
    ? createGeminiModel({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL })
    : null;
}

export function createAppWithLifecycle({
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
  seatEventBus,
  onRedisError,
  enableRedisRateLimit = true,
}: CreateAppOptions = {}) {
  const redisRateLimit =
    enableRedisRateLimit && env.REDIS_URL
      ? createManagedRedisRateLimit(env.REDIS_URL, { onError: onRedisError })
      : null;
  const base = createBaseApp({
    service: 'core',
    database,
    logLevel: env.LOG_LEVEL,
    corsOrigin: env.CORS_ORIGIN,
    trustProxyHops: env.TRUST_PROXY_HOPS,
    rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: env.RATE_LIMIT_MAX,
    ...(redisRateLimit
      ? { rateLimitStore: redisRateLimit.createStore('rl:core:api:') }
      : {}),
    metricsToken: env.METRICS_TOKEN,
    enableApiDocs: env.ENABLE_API_DOCS,
    openapi: openapi as unknown as Record<string, unknown>,
    captureRawBody: true,
  });
  const { app, metrics } = base;

  metrics.registerGaugeCollector(async () => {
    const [holdsRow, bookingRow] = await Promise.all([
      database('seat_holds')
        .where({ status: 'active' })
        .where('expires_at', '>', database.fn.now())
        .count<{ count: string }[]>('* as count')
        .first(),
      database('bookings')
        .select(
          database.raw('COUNT(*)::int AS total'),
          database.raw(
            "COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed",
          ),
        )
        .first<{ total: number; confirmed: number }>(),
    ]);
    const activeHolds = Number(holdsRow?.count ?? 0);
    const total = Number(bookingRow?.total ?? 0);
    const confirmed = Number(bookingRow?.confirmed ?? 0);
    return [
      { name: 'active_seat_holds', value: activeHolds },
      { name: 'bookings_total', value: total },
      { name: 'bookings_confirmed_total', value: confirmed },
      {
        name: 'booking_conversion_ratio',
        value: total > 0 ? Number((confirmed / total).toFixed(4)) : 0,
      },
    ];
  });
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
      {
        createRateLimitStore: redisRateLimit
          ? (prefix) => redisRateLimit.createStore(prefix)
          : undefined,
      },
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
  app.use(
    '/api/v1/admin/reports',
    createReportsRouter(createKnexReportsRepository(database), database),
  );
  app.use('/api/v1/cinemas', createCinemasRouter(database, seatEventBus));
  app.use('/api/v1/showtimes', createShowtimeLayoutRouter(database));
  app.use('/api/v1', createMoviesRouter(database));
  app.use('/api/v1/admin', createAdminMoviesRouter(database, resolvedAuthRepo));
  app.use('/api/v1/assistant', createAssistantRouter(database, assistantModel));
  app.use('/api/v1', createSchedulingRouter(database, seatEventBus));
  app.use(
    '/share',
    createShareRouter(database, {
      origin: env.APP_PUBLIC_URL,
      limit: env.RATE_LIMIT_MAX,
      windowMs: env.RATE_LIMIT_WINDOW_MS,
    }),
  );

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
    seatEventBus,
    database,
  );
  app.use(
    '/api/v1',
    createBookingsRouter(bookingsService, {
      lookupRateLimitMax: lookupRateLimitMax ?? env.LOOKUP_RATE_LIMIT_MAX,
      lookupRateLimitStore: redisRateLimit?.createStore(
        'rl:core:bookings:lookup:',
      ),
      requireLiveStaffAccess: createRequireCurrentAccess(resolvedAuthRepo),
      optionalLiveAccess: createOptionalCurrentAccess(resolvedAuthRepo),
    }),
  );

  base.finish({
    mapError: (err) =>
      isBookingsError(err)
        ? {
            status: err.status,
            code: err.code,
            message: err.message,
            details: err.details,
          }
        : null,
  });
  return {
    ...base,
    closeRateLimitStore: () => redisRateLimit?.close() ?? Promise.resolve(),
  };
}

export function createApp(options: CreateAppOptions = {}) {
  return createAppWithLifecycle({ enableRedisRateLimit: false, ...options })
    .app;
}
