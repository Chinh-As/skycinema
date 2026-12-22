import { errorSchema, healthSchema } from '@skycinema/contracts';
import type { z } from 'zod';

const DEFAULT_TIMEOUT_MS = 15_000;
const AUTH_REFRESH_SKIP_PATHS = [
  '/auth/refresh',
  '/auth/login',
  '/auth/register',
  '/auth/logout',
];

function getBaseUrl(): string {
  return (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/+$/, '');
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(options: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  }) {
    super(options.message);
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details;
    this.requestId = options.requestId;
  }
}

export type AuthTokenProvider = () => string | null;
export type AuthRefreshHandler = () => Promise<string | null>;

let authTokenProvider: AuthTokenProvider = () => null;
let authRefreshHandler: AuthRefreshHandler | null = null;
let inflightRefresh: Promise<string | null> | null = null;

export function setAuthTokenProvider(provider: AuthTokenProvider): void {
  authTokenProvider = provider;
}

export function setAuthRefreshHandler(
  handler: AuthRefreshHandler | null,
): void {
  authRefreshHandler = handler;
  inflightRefresh = null;
}

export function resetApiAuthHooks(): void {
  authTokenProvider = () => null;
  authRefreshHandler = null;
  inflightRefresh = null;
}

async function runSingleFlightRefresh(): Promise<string | null> {
  if (!authRefreshHandler) return null;
  if (!inflightRefresh) {
    inflightRefresh = authRefreshHandler().finally(() => {
      inflightRefresh = null;
    });
  }
  return inflightRefresh;
}

export interface ApiRequestOptions<
  S extends z.ZodType = z.ZodType,
> extends Omit<RequestInit, 'body'> {
  accessToken?: string | null;
  body?: unknown;
  schema?: S;
  timeoutMs?: number;
  skipAuthRefresh?: boolean;
  /** Skip automatically attaching Authorization from the registered token provider. */
  omitAuth?: boolean;
}

function createRequestSignal(
  callerSignal: AbortSignal | null | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void; didTimeout: () => boolean } {
  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    controller.abort(callerSignal?.reason);
  };
  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('Request timeout', 'TimeoutError'));
  }, timeoutMs);

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    },
  };
}

function shouldAttemptRefresh(
  path: string,
  status: number,
  skipAuthRefresh: boolean,
  omitAuth: boolean,
  alreadyRetried: boolean,
): boolean {
  if (status !== 401 || skipAuthRefresh || omitAuth || alreadyRetried) {
    return false;
  }
  if (!authRefreshHandler) return false;
  const pathname = path.split('?')[0] ?? path;
  return !AUTH_REFRESH_SKIP_PATHS.some((skip) => pathname === skip);
}

function toPlainHeaders(headers?: HeadersInit): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers) return result;
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      result[key] = value;
    });
  } else if (Array.isArray(headers)) {
    for (const [key, value] of headers) {
      result[key] = value;
    }
  } else {
    Object.assign(result, headers);
  }
  return result;
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  const lower = name.toLowerCase();
  return Object.keys(headers).some((k) => k.toLowerCase() === lower);
}

function serializeBody(
  body: unknown,
  headers: Record<string, string>,
): BodyInit | undefined {
  if (body === undefined || body === null) return undefined;
  if (
    typeof body === 'string' ||
    body instanceof FormData ||
    body instanceof URLSearchParams ||
    body instanceof Blob ||
    body instanceof ArrayBuffer
  ) {
    return body;
  }
  if (!hasHeader(headers, 'Content-Type')) {
    headers['Content-Type'] = 'application/json';
  }
  return JSON.stringify(body);
}

async function executeRequest<S extends z.ZodType>(
  path: string,
  options: ApiRequestOptions<S>,
  alreadyRetried: boolean,
): Promise<z.output<S>>;
async function executeRequest(
  path: string,
  options: ApiRequestOptions<never>,
  alreadyRetried: boolean,
): Promise<unknown>;
async function executeRequest(
  path: string,
  options: ApiRequestOptions,
  alreadyRetried: boolean,
): Promise<unknown> {
  const {
    accessToken,
    headers,
    body,
    schema,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipAuthRefresh = false,
    omitAuth = false,
    signal: callerSignal,
    ...rest
  } = options;

  const mergedHeaders = toPlainHeaders(headers);
  if (!hasHeader(mergedHeaders, 'Accept')) {
    mergedHeaders.Accept = 'application/json';
  }

  const serializedBody = serializeBody(body, mergedHeaders);
  if (
    serializedBody !== undefined &&
    !hasHeader(mergedHeaders, 'Content-Type')
  ) {
    if (typeof serializedBody === 'string') {
      mergedHeaders['Content-Type'] = 'application/json';
    }
  }

  const resolvedToken = omitAuth
    ? null
    : accessToken !== undefined
      ? accessToken
      : authTokenProvider();
  if (resolvedToken && resolvedToken.trim().length > 0) {
    mergedHeaders.Authorization = `Bearer ${resolvedToken.trim()}`;
  }

  const { signal, cleanup, didTimeout } = createRequestSignal(
    callerSignal,
    timeoutMs,
  );

  let response: Response;
  try {
    response = await fetch(`${getBaseUrl()}${path}`, {
      credentials: 'include',
      ...rest,
      body: serializedBody,
      headers: mergedHeaders,
      signal,
    });
  } catch (err) {
    if (didTimeout()) {
      throw new ApiError({
        status: 408,
        code: 'REQUEST_TIMEOUT',
        message: 'Yêu cầu quá thời gian chờ. Vui lòng thử lại.',
      });
    }
    if (callerSignal?.aborted) {
      throw err;
    }
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.',
    });
  } finally {
    cleanup();
  }

  if (
    shouldAttemptRefresh(
      path,
      response.status,
      skipAuthRefresh,
      omitAuth,
      alreadyRetried,
    )
  ) {
    const refreshedToken = await runSingleFlightRefresh();
    if (refreshedToken) {
      return executeRequest(
        path,
        { ...options, accessToken: refreshedToken },
        true,
      );
    }
  }

  if (response.status === 204) {
    if (schema) {
      const parsed = schema.safeParse(undefined);
      if (!parsed.success) {
        throw new ApiError({
          status: 502,
          code: 'INVALID_RESPONSE',
          message: 'Máy chủ trả về dữ liệu không hợp lệ.',
          details: parsed.error.issues,
        });
      }
      return parsed.data;
    }
    return undefined;
  }

  const payload = (await response.json().catch(() => null)) as unknown;

  if (!response.ok) {
    const parsedError = errorSchema.safeParse(payload);
    if (parsedError.success) {
      throw new ApiError({
        status: response.status,
        code: parsedError.data.error.code,
        message: parsedError.data.error.message,
        details: parsedError.data.error.details,
        requestId: parsedError.data.requestId,
      });
    }
    throw new ApiError({
      status: response.status,
      code: 'HTTP_ERROR',
      message: `Không thể kết nối API (${response.status})`,
    });
  }

  if (schema) {
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new ApiError({
        status: 502,
        code: 'INVALID_RESPONSE',
        message: 'Máy chủ trả về dữ liệu không hợp lệ.',
        details: parsed.error.issues,
      });
    }
    return parsed.data;
  }

  return payload;
}

export function apiRequest<S extends z.ZodType>(
  path: string,
  options: ApiRequestOptions<S> & { schema: S },
): Promise<z.output<S>>;
export function apiRequest(
  path: string,
  options?: ApiRequestOptions,
): Promise<unknown>;
export function apiRequest(
  path: string,
  options: ApiRequestOptions = {},
): Promise<unknown> {
  return executeRequest(path, options, false);
}

export function apiGet<S extends z.ZodType>(
  path: string,
  options: Omit<ApiRequestOptions<S>, 'method' | 'body'> & { schema: S },
): Promise<z.output<S>>;
export function apiGet(
  path: string,
  options?: Omit<ApiRequestOptions, 'method' | 'body'>,
): Promise<unknown>;
export function apiGet(
  path: string,
  options: Omit<ApiRequestOptions, 'method' | 'body'> = {},
): Promise<unknown> {
  return apiRequest(path, { ...options, method: 'GET' });
}

type NoBodyOpts<S extends z.ZodType> = Omit<
  ApiRequestOptions<S>,
  'method' | 'body'
>;

interface ApiClient {
  request: typeof apiRequest;
  get: {
    <S extends z.ZodType>(
      path: string,
      options: NoBodyOpts<S> & { schema: S },
    ): Promise<z.output<S>>;
    (path: string, options?: NoBodyOpts<z.ZodType>): Promise<unknown>;
  };
  post: {
    <S extends z.ZodType>(
      path: string,
      body: unknown,
      options: NoBodyOpts<S> & { schema: S },
    ): Promise<z.output<S>>;
    (
      path: string,
      body?: unknown,
      options?: NoBodyOpts<z.ZodType>,
    ): Promise<unknown>;
  };
  put: {
    <S extends z.ZodType>(
      path: string,
      body: unknown,
      options: NoBodyOpts<S> & { schema: S },
    ): Promise<z.output<S>>;
    (
      path: string,
      body?: unknown,
      options?: NoBodyOpts<z.ZodType>,
    ): Promise<unknown>;
  };
  patch: {
    <S extends z.ZodType>(
      path: string,
      body: unknown,
      options: NoBodyOpts<S> & { schema: S },
    ): Promise<z.output<S>>;
    (
      path: string,
      body?: unknown,
      options?: NoBodyOpts<z.ZodType>,
    ): Promise<unknown>;
  };
  delete: {
    <S extends z.ZodType>(
      path: string,
      options: NoBodyOpts<S> & { schema: S },
    ): Promise<z.output<S>>;
    (path: string, options?: NoBodyOpts<z.ZodType>): Promise<unknown>;
  };
}

export const apiClient: ApiClient = {
  request: apiRequest,
  get: (path: string, options?: NoBodyOpts<z.ZodType>) =>
    apiRequest(path, { ...options, method: 'GET' }),
  post: (path: string, body?: unknown, options?: NoBodyOpts<z.ZodType>) =>
    apiRequest(path, { ...options, method: 'POST', body }),
  put: (path: string, body?: unknown, options?: NoBodyOpts<z.ZodType>) =>
    apiRequest(path, { ...options, method: 'PUT', body }),
  patch: (path: string, body?: unknown, options?: NoBodyOpts<z.ZodType>) =>
    apiRequest(path, { ...options, method: 'PATCH', body }),
  delete: (path: string, options?: NoBodyOpts<z.ZodType>) =>
    apiRequest(path, { ...options, method: 'DELETE' }),
};

export async function getHealth() {
  return apiClient.get('/health', { schema: healthSchema });
}
