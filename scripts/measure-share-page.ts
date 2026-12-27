import { chromium, type Browser } from '@playwright/test';
import { scheduleListSchema } from '@skycinema/contracts';

const RUNS = 7;
const origin = process.argv[2] ?? 'http://localhost:8080';

type Sample = {
  fcp: number;
  lcp: number;
  transferKb: number;
  scriptKb: number;
  requests: number;
};

async function pickMovie() {
  const response = await fetch(
    new URL('/api/v1/showtimes?pageSize=100', origin),
  );
  if (!response.ok) throw new Error(`Showtimes HTTP ${response.status}`);
  const { data } = scheduleListSchema.parse(await response.json());
  const show = data.find((row) => !row.onlineBookingClosed);
  if (!show) throw new Error('Cần ít nhất một suất còn bán online để đo.');
  return { id: show.movieId, title: show.movieTitle };
}

async function measure(browser: Browser, path: string, title: string) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 800 },
    deviceScaleFactor: 2,
  });
  try {
    const page = await context.newPage();
    const client = await context.newCDPSession(page);
    const types = new Map<string, string>();
    let bytes = 0;
    let scriptBytes = 0;
    let requests = 0;
    client.on('Network.requestWillBeSent', () => {
      requests += 1;
    });
    client.on('Network.responseReceived', (event) => {
      types.set(event.requestId, event.type);
    });
    client.on('Network.loadingFinished', (event) => {
      bytes += event.encodedDataLength;
      if (types.get(event.requestId) === 'Script') {
        scriptBytes += event.encodedDataLength;
      }
    });
    await client.send('Network.enable');
    await client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.addInitScript({
      content: `window.__lcp = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) window.__lcp = entry.startTime;
        }).observe({ type: 'largest-contentful-paint', buffered: true });`,
    });
    await page.goto(new URL(path, origin).href, { timeout: 60_000 });
    await page.getByRole('heading', { level: 1, name: title }).waitFor();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(700);
    const paint = await page.evaluate(() => ({
      fcp:
        performance.getEntriesByName('first-contentful-paint')[0]?.startTime ??
        NaN,
      lcp: (window as unknown as { __lcp: number }).__lcp,
    }));
    return {
      ...paint,
      transferKb: bytes / 1024,
      scriptKb: scriptBytes / 1024,
      requests,
    } satisfies Sample;
  } finally {
    await context.close();
  }
}

function median(samples: Sample[], key: keyof Sample) {
  const values = samples.map((sample) => sample[key]).sort((a, b) => a - b);
  return Math.round(values[Math.floor(values.length / 2)] ?? NaN);
}

const movie = await pickMovie();
const pages = {
  CSR: `/movies/${movie.id}`,
  SSR: `/share/movies/${movie.id}`,
} as const;
const samples: Record<keyof typeof pages, Sample[]> = { CSR: [], SSR: [] };
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL,
});
try {
  for (let run = 0; run <= RUNS; run += 1) {
    for (const kind of run % 2
      ? (['CSR', 'SSR'] as const)
      : (['SSR', 'CSR'] as const)) {
      const sample = await measure(browser, pages[kind], movie.title);
      if (run > 0) samples[kind].push(sample);
    }
  }
} finally {
  await browser.close();
}

console.log(`${origin} · ${movie.title} · trung vị ${RUNS} lần`);
console.table(
  Object.fromEntries(
    (['CSR', 'SSR'] as const).map((kind) => [
      kind,
      {
        'FCP (ms)': median(samples[kind], 'fcp'),
        'LCP (ms)': median(samples[kind], 'lcp'),
        'Tải (KB)': median(samples[kind], 'transferKb'),
        'JavaScript (KB)': median(samples[kind], 'scriptKb'),
        Request: median(samples[kind], 'requests'),
      },
    ]),
  ),
);
