type Operation = {
  operationId?: string;
  responses?: Record<string, unknown>;
  security?: Record<string, string[]>[];
  [key: string]: unknown;
};
type Document = {
  info: Record<string, unknown>;
  paths: Record<string, Record<string, Operation>>;
  servers?: { url: string; description?: string }[];
  security?: Record<string, string[]>[];
  components?: {
    securitySchemes?: Record<string, unknown>;
    schemas?: Record<string, unknown>;
  };
};

/** Shared transport guarantees: public by default; protected routes declare their own schemes. */
export function completeOpenApi<T extends object>(value: T): T {
  const document = value as unknown as Document;
  document.servers = [
    { url: '/', description: 'Same origin as this API document' },
  ];
  document.security = [];
  for (const [path, item] of Object.entries(document.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
      operation.operationId ??= `${method}_${path.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
      // BaseApp applies the same rate limiter to every /api operation.
      if (path.startsWith('/api/')) {
        operation.responses ??= {};
        operation.responses['429'] ??= {
          description:
            'Rate limit exceeded. Retry after the Retry-After header.',
        };
      }
      if (
        process.env.SERVICE_AUTH_MODE === 'ed25519' &&
        operation.security?.some(
          (s) =>
            'CoreServiceSecret' in s ||
            'ServiceToken' in s ||
            'NotificationSecret' in s,
        )
      ) {
        document.components ??= {};
        document.components.securitySchemes ??= {};
        document.components.securitySchemes.ServiceJWT = {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Ed25519 JWT',
          description:
            'Core-issued JWT. Audience is this service, exact per-operation scope, maximum lifetime 60 seconds. Required in SERVICE_AUTH_MODE=ed25519 in addition to the API key.',
        };
        operation['x-service-scope'] = path.includes('/payments/')
          ? method === 'get'
            ? 'payments:read'
            : path.endsWith('/refund')
              ? 'payments:refund'
              : path.endsWith('/simulate')
                ? 'payments:simulate'
                : 'payments:create'
          : path.endsWith('/internal/auth-emails')
            ? 'auth-email:send'
            : 'notifications:enqueue';
        operation.security = operation.security.map((s) => ({
          ...s,
          ServiceJWT: [],
        }));
      }
    }
  }
  // Zod emits some schemas inline and also registers the same named component.
  // Keep all schemas used by paths, webhooks or other referenced schemas; drop
  // only unreachable duplicates, without deleting any endpoint's schema.
  const referenced = new Set<string>();
  function collect(node: unknown) {
    if (!node || typeof node !== 'object') return;
    for (const [key, item] of Object.entries(node)) {
      if (
        key === '$ref' &&
        typeof item === 'string' &&
        item.startsWith('#/components/schemas/')
      ) {
        const name = item.split('/')[3];
        if (name && !referenced.has(name)) {
          referenced.add(name);
          collect(document.components?.schemas?.[name]);
        }
      } else collect(item);
    }
  }
  collect(document.paths);
  collect((document as Document & { webhooks?: unknown }).webhooks);
  if (document.components?.schemas) {
    for (const name of Object.keys(document.components.schemas)) {
      if (!referenced.has(name)) delete document.components.schemas[name];
    }
  }
  return value;
}
