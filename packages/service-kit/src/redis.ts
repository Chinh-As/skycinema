import { createClient } from 'redis';
import { RedisStore } from 'rate-limit-redis';
import type { Store } from 'express-rate-limit';

/** Creates a Redis-backed store while keeping Redis optional for local runs. */
export function createRedisRateLimitStore(redisUrl: string): Store {
  const client = createClient({ url: redisUrl });
  const connection = client.connect().catch(() => undefined);

  return new RedisStore({
    sendCommand: async (...args: string[]) => {
      await connection;
      return client.sendCommand(args);
    },
  });
}
