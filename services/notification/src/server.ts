import { createApp } from './app';
import { env } from './config';
import { db } from './db';
const server = createApp().listen(env.PORT, '0.0.0.0', () =>
  console.log('notification listening on ' + env.PORT),
);
const shutdown = () => {
  server.close(() => {
    void db.destroy().then(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
