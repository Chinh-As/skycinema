import { randomBytes } from 'node:crypto';
import type { RequestHandler } from 'express';

const TRACEPARENT_PATTERN = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;

export interface TraceContext {
  traceId: string;
  spanId: string;
  traceFlags: string;
  traceparent: string;
}

export function parseTraceparent(header?: string | null): TraceContext | null {
  if (!header) return null;
  const match = TRACEPARENT_PATTERN.exec(header.trim());
  if (!match) return null;
  const traceId = match[1]?.toLowerCase();
  const spanId = match[2]?.toLowerCase();
  const traceFlags = match[3]?.toLowerCase();
  if (
    !traceId ||
    !spanId ||
    !traceFlags ||
    traceId === '00000000000000000000000000000000' ||
    spanId === '0000000000000000'
  ) {
    return null;
  }
  return {
    traceId,
    spanId,
    traceFlags,
    traceparent: `00-${traceId}-${spanId}-${traceFlags}`,
  };
}

export function createTraceContext(
  incomingHeader?: string | null,
): TraceContext {
  const parsed = parseTraceparent(incomingHeader);
  const traceId = parsed?.traceId ?? randomBytes(16).toString('hex');
  const spanId = randomBytes(8).toString('hex');
  const traceFlags = parsed?.traceFlags ?? '01';
  return {
    traceId,
    spanId,
    traceFlags,
    traceparent: `00-${traceId}-${spanId}-${traceFlags}`,
  };
}

export function tracePropagationMiddleware(): RequestHandler {
  return (req, res, next) => {
    const context = createTraceContext(req.header('traceparent'));
    (req as { traceContext?: TraceContext }).traceContext = context;
    res.setHeader('traceparent', context.traceparent);
    next();
  };
}

export interface TelemetryOptions {
  serviceName: string;
  otlpEndpoint?: string;
}

export interface TelemetryHandle {
  enabled: boolean;
  shutdown: () => Promise<void>;
}

/**
 * Initializes OpenTelemetry SDK dynamically when OTEL_EXPORTER_OTLP_ENDPOINT
 * is configured and the optional @opentelemetry/sdk-node package is present.
 * W3C traceparent propagation middleware always runs regardless.
 */
export async function startTelemetry({
  serviceName,
  otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
}: TelemetryOptions): Promise<TelemetryHandle> {
  if (!otlpEndpoint) {
    return { enabled: false, shutdown: async () => undefined };
  }
  try {
    const moduleName = '@opentelemetry/sdk-node';
    const sdkModule = (await import(moduleName)) as {
      NodeSDK?: new (config: { serviceName: string }) => {
        start: () => void | Promise<void>;
        shutdown: () => Promise<void>;
      };
    };
    if (!sdkModule.NodeSDK) {
      return { enabled: false, shutdown: async () => undefined };
    }
    const sdk = new sdkModule.NodeSDK({ serviceName });
    await sdk.start();
    return {
      enabled: true,
      shutdown: () => sdk.shutdown(),
    };
  } catch {
    return { enabled: false, shutdown: async () => undefined };
  }
}
