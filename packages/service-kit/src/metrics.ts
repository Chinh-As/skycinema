import type { RequestHandler } from 'express';
import type { Knex } from 'knex';
import { readKnexPoolStats } from './pool';

const LATENCY_BUCKETS_SECONDS = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];

function escapeLabel(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
}

function labelKey(labels: Record<string, string>): string {
  return Object.entries(labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}="${escapeLabel(v)}"`)
    .join(',');
}

export interface MetricsRegistry {
  service: string;
  incCounter: (
    name: string,
    labels?: Record<string, string>,
    delta?: number,
  ) => void;
  setGauge: (
    name: string,
    value: number,
    labels?: Record<string, string>,
  ) => void;
  observeDuration: (
    name: string,
    seconds: number,
    labels?: Record<string, string>,
  ) => void;
  httpMetricsMiddleware: () => RequestHandler;
  renderPrometheus: () => Promise<string>;
  registerGaugeCollector: (
    collector: () =>
      | Promise<
          Array<{
            name: string;
            value: number;
            labels?: Record<string, string>;
          }>
        >
      | Array<{ name: string; value: number; labels?: Record<string, string> }>,
  ) => void;
}

export function createMetricsRegistry(
  service: string,
  database?: Knex,
): MetricsRegistry {
  const counters = new Map<
    string,
    { name: string; labels: string; value: number }
  >();
  const gauges = new Map<
    string,
    { name: string; labels: string; value: number }
  >();
  const histograms = new Map<
    string,
    {
      name: string;
      labels: string;
      buckets: number[];
      sum: number;
      count: number;
    }
  >();
  const collectors: Array<
    () =>
      | Promise<
          Array<{
            name: string;
            value: number;
            labels?: Record<string, string>;
          }>
        >
      | Array<{ name: string; value: number; labels?: Record<string, string> }>
  > = [];

  if (database) {
    collectors.push(() => {
      const stats = readKnexPoolStats(database);
      return [
        {
          name: 'db_pool_connections',
          value: stats.used,
          labels: { service, state: 'used' } as Record<string, string>,
        },
        {
          name: 'db_pool_connections',
          value: stats.free,
          labels: { service, state: 'free' } as Record<string, string>,
        },
        {
          name: 'db_pool_pending_acquires',
          value: stats.pendingAcquires,
          labels: { service } as Record<string, string>,
        },
        {
          name: 'db_pool_pending_creates',
          value: stats.pendingCreates,
          labels: { service } as Record<string, string>,
        },
      ];
    });
  }

  function incCounter(
    name: string,
    labels: Record<string, string> = {},
    delta = 1,
  ) {
    const l = labelKey({ service, ...labels });
    const k = `${name}|${l}`;
    const existing = counters.get(k);
    if (existing) existing.value += delta;
    else counters.set(k, { name, labels: l, value: delta });
  }

  function setGauge(
    name: string,
    value: number,
    labels: Record<string, string> = {},
  ) {
    const l = labelKey({ service, ...labels });
    gauges.set(`${name}|${l}`, { name, labels: l, value });
  }

  function observeDuration(
    name: string,
    seconds: number,
    labels: Record<string, string> = {},
  ) {
    const l = labelKey({ service, ...labels });
    const k = `${name}|${l}`;
    let hist = histograms.get(k);
    if (!hist) {
      hist = {
        name,
        labels: l,
        buckets: LATENCY_BUCKETS_SECONDS.map(() => 0),
        sum: 0,
        count: 0,
      };
      histograms.set(k, hist);
    }
    hist.sum += seconds;
    hist.count += 1;
    LATENCY_BUCKETS_SECONDS.forEach((le, idx) => {
      if (seconds <= le) {
        hist.buckets[idx] = (hist.buckets[idx] ?? 0) + 1;
      }
    });
  }

  function httpMetricsMiddleware(): RequestHandler {
    return (req, res, next) => {
      if (req.path === '/metrics') {
        next();
        return;
      }
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        const seconds = Number(process.hrtime.bigint() - start) / 1e9;
        const route = req.route?.path
          ? String(req.baseUrl + req.route.path)
          : req.baseUrl || 'unmatched';
        const labels = {
          method: req.method,
          route,
          status: String(res.statusCode),
        };
        incCounter('http_requests_total', labels);
        observeDuration('http_request_duration_seconds', seconds, {
          method: req.method,
          route,
        });
      });
      next();
    };
  }

  async function renderPrometheus(): Promise<string> {
    const lines: string[] = [
      '# HELP http_requests_total Total HTTP requests handled.',
      '# TYPE http_requests_total counter',
    ];
    for (const entry of counters.values()) {
      lines.push(`${entry.name}{${entry.labels}} ${entry.value}`);
    }

    lines.push(
      '# HELP http_request_duration_seconds HTTP request latency histogram.',
      '# TYPE http_request_duration_seconds histogram',
    );
    for (const entry of histograms.values()) {
      LATENCY_BUCKETS_SECONDS.forEach((le, idx) => {
        lines.push(
          `${entry.name}_bucket{${entry.labels},le="${le}"} ${entry.buckets[idx] ?? 0}`,
        );
      });
      lines.push(
        `${entry.name}_bucket{${entry.labels},le="+Inf"} ${entry.count}`,
      );
      lines.push(`${entry.name}_sum{${entry.labels}} ${entry.sum.toFixed(6)}`);
      lines.push(`${entry.name}_count{${entry.labels}} ${entry.count}`);
    }

    const dynamicGauges: Array<{
      name: string;
      value: number;
      labels?: Record<string, string>;
    }> = [];
    for (const collector of collectors) {
      try {
        dynamicGauges.push(...(await collector()));
      } catch {
        // Never break /metrics scrape if an optional domain gauge query fails.
      }
    }

    const seenGaugeTypes = new Set<string>();
    for (const entry of gauges.values()) {
      if (!seenGaugeTypes.has(entry.name)) {
        seenGaugeTypes.add(entry.name);
        lines.push(`# TYPE ${entry.name} gauge`);
      }
      lines.push(`${entry.name}{${entry.labels}} ${entry.value}`);
    }
    for (const g of dynamicGauges) {
      if (!seenGaugeTypes.has(g.name)) {
        seenGaugeTypes.add(g.name);
        lines.push(`# TYPE ${g.name} gauge`);
      }
      const l = labelKey({ service, ...(g.labels ?? {}) });
      lines.push(`${g.name}{${l}} ${g.value}`);
    }

    return `${lines.join('\n')}\n`;
  }

  return {
    service,
    incCounter,
    setGauge,
    observeDuration,
    httpMetricsMiddleware,
    renderPrometheus,
    registerGaugeCollector: (collector) => {
      collectors.push(collector);
    },
  };
}
