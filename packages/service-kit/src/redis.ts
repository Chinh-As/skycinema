import { createClient } from 'redis';
import { RedisStore } from 'rate-limit-redis';
import type { Store } from 'express-rate-limit';

export interface RedisRateLimitOptions {
  prefix?: string;
  onError?: (err: unknown) => void;
}

export interface ManagedRedisRateLimit {
  createStore: (prefix?: string) => Store;
  close: () => Promise<void>;
}

export function createManagedRedisRateLimit(
  redisUrl: string,
  options: { onError?: (err: unknown) => void } = {},
): ManagedRedisRateLimit {
  const client = createClient({ url: redisUrl });
  client.on('error', (err) => {
    options.onError?.(err);
  });
  const connection = client.connect().catch((err) => {
    options.onError?.(err);
    return undefined;
  });

  return {
    createStore(prefix = 'rl:'): Store {
      return new RedisStore({
        prefix,
        sendCommand: async (...args: string[]) => {
          await connection;
          if (!client.isOpen) {
            const err = new Error('Redis rate-limit store is unavailable');
            options.onError?.(err);
            throw err;
          }
          return client.sendCommand(args);
        },
      });
    },
    async close() {
      await connection;
      if (client.isOpen) {
        await client.quit().catch(() => client.disconnect());
      }
    },
  };
}

/** Creates a Redis-backed store while keeping Redis optional for local runs. */
export function createRedisRateLimitStore(
  redisUrl: string,
  options: RedisRateLimitOptions = {},
): Store {
  return createManagedRedisRateLimit(redisUrl, {
    onError: options.onError,
  }).createStore(options.prefix);
}
