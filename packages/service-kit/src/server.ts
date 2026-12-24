import type { Express } from 'express';
import type { Logger } from 'pino';

export interface GracefulServerOptions {
  app: Express;
  service: string;
  port: number;
  host?: string;
  logger: Logger;
  setDraining?: (value: boolean) => void;
  onDrain?: () => void;
  onShutdown?: () => Promise<void>;
  shutdownTimeoutMs?: number;
}

export function startGracefulServer({
  app,
  service,
  port,
  host = '0.0.0.0',
  logger,
  setDraining,
  onDrain,
  onShutdown,
  shutdownTimeoutMs = 10_000,
}: GracefulServerOptions) {
  let shuttingDown = false;
  const server = app.listen(port, host, () => {
    logger.info({ service, port, host }, `${service} listening on ${port}`);
  });

  const shutdown = (signal: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    setDraining?.(true);
    logger.info({ service, signal }, 'Graceful shutdown started');
    const forceTimer = setTimeout(() => {
      logger.error({ service, signal }, 'Graceful shutdown timed out');
      process.exit(1);
    }, shutdownTimeoutMs);
    forceTimer.unref();

    onDrain?.();
    server.close(() => {
      void (onShutdown?.() ?? Promise.resolve())
        .then(() => {
          clearTimeout(forceTimer);
          logger.info({ service, signal }, 'Graceful shutdown completed');
          process.exit(exitCode);
        })
        .catch((err) => {
          clearTimeout(forceTimer);
          logger.error({ service, err }, 'Error during graceful shutdown');
          process.exit(1);
        });
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM', 0));
  process.on('SIGINT', () => shutdown('SIGINT', 0));
  process.on('unhandledRejection', (reason) => {
    logger.error({ service, err: reason }, 'Unhandled promise rejection');
    shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err) => {
    logger.error({ service, err }, 'Uncaught exception');
    shutdown('uncaughtException', 1);
  });

  return { server, shutdown };
}
