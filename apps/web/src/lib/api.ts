import { errorSchema, healthSchema } from '@skycinema/contracts';

const base = import.meta.env.VITE_API_URL || '/api/v1';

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

export async function apiRequest(
  path: string,
  options: RequestInit & { accessToken?: string } = {},
): Promise<unknown> {
  const { accessToken, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);

  if (rest.body && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    mergedHeaders.set('Authorization', `Bearer ${accessToken}`);
  }

  const response = await fetch(base + path, {
    credentials: 'include',
    ...rest,
    headers: mergedHeaders,
  });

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

  return payload;
}

export async function apiGet(path: string) {
  return apiRequest(path);
}

export async function getHealth() {
  return healthSchema.parse(await apiGet('/health'));
}
