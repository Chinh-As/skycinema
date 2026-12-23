import type { NotificationEmailService } from './service';

export interface NotificationWorkerHandle {
  stop: () => Promise<void>;
}

export function startNotificationEmailWorker(options: {
  service: NotificationEmailService;
  pollMs?: number;
  onError?: (err: unknown) => void;
}): NotificationWorkerHandle {
  const pollMs = options.pollMs ?? 1500;
  let stopped = false;
  let currentRun: Promise<void> | null = null;
  let timer: NodeJS.Timeout | null = null;

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      currentRun = (async () => {
        try {
          while (!stopped) {
            const processed = await options.service.processNextDueJob();
            if (!processed) break;
          }
        } catch (err) {
          options.onError?.(err);
        } finally {
          currentRun = null;
          schedule();
        }
      })();
    }, pollMs);
    timer.unref?.();
  };

  schedule();

  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (currentRun) await currentRun;
    },
  };
}
